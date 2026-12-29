import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
const exec = promisify(execFile);
async function git(path, ...args) {
  return (
    await exec('git', ['--no-optional-locks', ...args], { cwd: path, windowsHide: true, timeout: 12000 })
  ).stdout.trimEnd();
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
function report(q, name, entry, skip) {
  for (const field of ['Photo', 'Owner']) {
    const value = entry[field];
    if (
      !value ||
      value.length > 2000 ||
      /^(none\b|n\/a\b|unknown\b)/i.test(value) ||
      skip.some((prefix) => value.toLowerCase().startsWith(prefix.toLowerCase()))
    )
      continue;
    const source = createHash('sha256')
      .update(name + field + value.toLowerCase())
      .digest('hex');
    const title = field === 'Photo' ? 'Photo request from ' + name : 'Feedback for ' + name;
    q.importNote(source, name, field === 'Photo' ? 'Photo' : 'Feedback', title, value);
  }
}
export async function inspect(q, sync = true, scanned = new Set(), project) {
  const root = project.folder,
    watchedPaths = project.watch.paths,
    roles = project.roles.map((r) => [r.actor, r.branch, r.handoff, r.id]);
  const folders = new Map();
  for (const block of (await git(root, 'worktree', 'list', '--porcelain', '-z')).split('\0\0')) {
    const parts = block.split('\0');
    folders.set(parts.find((x) => x.startsWith('branch refs/heads/'))?.slice(18), parts[0].slice(9));
  }
  const main = await git(root, 'rev-parse', project.branch);
  const mainHistory = new Set((await git(root, 'rev-list', main)).split(/\r?\n/));
  const candidates = new Map();
  const agents = await Promise.all(
    roles.map(async ([name, branch, file, roleId]) => {
      const folder = folders.get(branch);
      try {
        if (!folder) throw Error('missing');
        const path = join(folder, file);
        const head = await git(folder, 'rev-parse', 'HEAD');
        const [body, info, log, edits, counts, revision] = await Promise.all([
          readFile(path, 'utf8'),
          stat(path),
          git(folder, 'log', '-4', '--format=%h %s'),
          git(folder, 'status', '--porcelain'),
          git(folder, 'rev-list', '--left-right', '--count', main + '...' + head),
          !project.watch.sources.includes(roleId)
            ? ''
            : git(folder, 'log', '-1', '--format=%H %s', head, '--', ...watchedPaths),
        ]);
        if ((await git(folder, 'rev-parse', 'HEAD')) !== head)
          throw Error('Branch changed during inspection.');
        const [behind, pending] = counts.split(/\s+/).map(Number);
        const buildHash = revision.split(' ')[0];
        if (buildHash && (branch === project.branch || !mainHistory.has(buildHash)))
          candidates.set(buildHash, revision.slice(41));
        const fields = parse(body);
        const handoffDirty = edits.includes(file);
        if (sync && !handoffDirty) report(q, name, fields, project.watch.skipNotes || []);
        const substantive = edits
          .split(/\r?\n/)
          .some((line) => line && !project.watch.ignored?.includes(line.slice(3)));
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
          buildHash,
          buildTitle: revision.slice(41),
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
    const id = a.fields?.Task?.match(/[A-Z]+-\d+[AB]?/)?.[0];
    if (id) counts.set(id, [...(counts.get(id) || []), a.name]);
  }
  const conflicts = [...counts]
    .filter(([, names]) => names.length > 1)
    .map(
      ([id, names]) =>
        id + ' appears in ' + names.join(' and ') + '. Check scope before doing duplicate work.',
    );
  if ((await git(root, 'rev-parse', project.branch)) !== main)
    throw Error('Integration branch changed during inspection.');
  const items = q.items();
  const known = new Set(items.map((t) => t.review).filter(Boolean));
  const linked = sync
    ? items.filter(
        (t) =>
          t.commit &&
          project.roles.some((r) => r.actor === t.assignee && project.watch.implementers?.includes(r.id)) &&
          !known.has(t.commit) &&
          !scanned.has(t.commit),
      )
    : [];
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
        ...watchedPaths,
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
