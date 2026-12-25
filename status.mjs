import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
const exec = promisify(execFile);
const root = resolve(process.env.STLM_ROOT || join(import.meta.dirname, '../stlm'));
const roles = [
  ['Claude', 'build/walk', 'build'],
  ['Gemini', 'research/route', 'research'],
  ['Codex', 'main', 'integration'],
];
async function git(path, ...args) {
  return (
    await exec('git', ['--no-optional-locks', ...args], { cwd: path, windowsHide: true, timeout: 12000 })
  ).stdout.trimEnd();
}
const gamePaths = [
  'src',
  'public',
  'worker',
  'index.html',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'tsconfig.json',
  'wrangler.jsonc',
];
export async function resolveCommit(actor, ref, review = false) {
  if (!/^[a-f0-9]{7,40}$/i.test(ref || '')) throw Error('Use an unambiguous commit hash.');
  const hash = await git(root, 'rev-parse', '--verify', ref + '^{commit}');
  const branch = roles.find(([role]) => role === actor)?.[1];
  if (!review) await git(root, 'merge-base', '--is-ancestor', hash, branch);
  return hash;
}
export function parse(body) {
  const out = {};
  for (const line of body.split(/\r?\n/)) {
    if (/^##\s/.test(line)) break;
    const row = /^- (.+?) — (.+)/.exec(line);
    if (row && !Object.hasOwn(out, row[1])) out[row[1]] = row[2].trim();
  }
  return out;
}
function report(q, name, entry) {
  for (const field of ['Photo', 'Owner']) {
    const value = entry[field];
    if (
      !value ||
      value.length > 2000 ||
      /^(none\b|n\/a\b|unknown\b|optional daylight photos above)/i.test(value)
    )
      continue;
    const source = createHash('sha256')
      .update(name + field + value.toLowerCase())
      .digest('hex');
    const title = field === 'Photo' ? 'Photo request from ' + name : 'Feedback for ' + name;
    q.importNote(source, name, field === 'Photo' ? 'Photo' : 'Feedback', title, value);
  }
}
export async function inspect(q, sync = true) {
  const folders = new Map();
  for (const block of (await git(root, 'worktree', 'list', '--porcelain', '-z')).split('\0\0')) {
    const parts = block.split('\0');
    folders.set(parts.find((x) => x.startsWith('branch refs/heads/'))?.slice(18), parts[0].slice(9));
  }
  const main = await git(root, 'rev-parse', 'main');
  const mainHistory = new Set((await git(root, 'rev-list', main)).split(/\r?\n/));
  const candidates = new Map();
  const agents = await Promise.all(
    roles.map(async ([name, branch, file]) => {
      const folder = folders.get(branch);
      try {
        if (!folder) throw Error('missing');
        const path = join(folder, 'handoffs', file + '.md');
        const head = await git(folder, 'rev-parse', 'HEAD');
        const [body, info, log, edits, counts, game] = await Promise.all([
          readFile(path, 'utf8'),
          stat(path),
          git(folder, 'log', '-4', '--format=%h %s'),
          git(folder, 'status', '--porcelain'),
          git(folder, 'rev-list', '--left-right', '--count', main + '...' + head),
          name === 'Gemini' ? '' : git(folder, 'log', '-1', '--format=%H %s', head, '--', ...gamePaths),
        ]);
        if ((await git(folder, 'rev-parse', 'HEAD')) !== head)
          throw Error('Branch changed during inspection.');
        const [behind, pending] = counts.split(/\s+/).map(Number);
        const gameHash = game.split(' ')[0];
        if (gameHash && (name === 'Codex' || !mainHistory.has(gameHash)))
          candidates.set(gameHash, game.slice(41));
        const fields = parse(body);
        const handoffDirty = edits.includes('handoffs/' + file + '.md');
        if (sync && !handoffDirty) report(q, name, fields);
        const substantive = edits
          .split(/\r?\n/)
          .some(
            (line) => line && !/^(AGENTS\.md|GEMINI\.md|CLAUDE\.md|docs\/resume\.md)$/.test(line.slice(3)),
          );
        const stale =
          !handoffDirty &&
          !substantive &&
          /uncommitted|commit approval|approval for a specific commit/i.test(
            [fields.State, fields.Needs, fields.Blockers].join(' '),
          );
        return {
          name,
          branch,
          fields,
          log,
          edits: edits ? edits.split('\n').length : 0,
          head,
          behind,
          pending,
          stale,
          gameHash,
          gameTitle: game.slice(41),
          time: info.mtimeMs,
          draft: handoffDirty,
        };
      } catch {
        return { name, branch, missing: true };
      }
    }),
  );
  const counts = new Map();
  for (const a of agents) {
    const id = a.fields?.Task?.match(/CITY-\d+[AB]?/)?.[0];
    if (id) counts.set(id, [...(counts.get(id) || []), a.name]);
  }
  const conflicts = [...counts]
    .filter(([, names]) => names.length > 1)
    .map(
      ([id, names]) =>
        id + ' appears in ' + names.join(' and ') + '. Check scope before doing duplicate work.',
    );
  if ((await git(root, 'rev-parse', 'main')) !== main) throw Error('Main changed during inspection.');
  const items = q.items();
  const known = new Set(items.map((t) => t.review).filter(Boolean));
  const linked = items.filter((t) => t.commit && t.assignee === 'Claude' && !known.has(t.commit));
  for (const t of linked) {
    if (
      !candidates.has(t.commit) &&
      (await git(
        root,
        'diff-tree',
        '--root',
        '--no-commit-id',
        '--name-only',
        '-r',
        t.commit,
        '--',
        ...gamePaths,
      ))
    )
      candidates.set(t.commit, t.title);
  }
  if (sync) for (const [hash, title] of candidates) if (!known.has(hash)) q.ensureReview(hash, title);
  const integrated = [
    ...new Set(
      q
        .items()
        .map((t) => t.commit || t.review)
        .filter((h) => mainHistory.has(h)),
    ),
  ];
  return { agents, conflicts, checked: Date.now(), main, integrated };
}
