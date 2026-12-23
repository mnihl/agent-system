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
function parse(body) {
  const out = {};
  for (const line of body.split(/\r?\n/)) {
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
export async function inspect(q) {
  const folders = new Map();
  for (const block of (await git(root, 'worktree', 'list', '--porcelain', '-z')).split('\0\0')) {
    const parts = block.split('\0');
    folders.set(parts.find((x) => x.startsWith('branch refs/heads/'))?.slice(18), parts[0].slice(9));
  }
  const agents = await Promise.all(
    roles.map(async ([name, branch, file]) => {
      const folder = folders.get(branch);
      try {
        if (!folder) throw Error('missing');
        const path = join(folder, 'handoffs', file + '.md');
        const [body, info, log, edits, count] = await Promise.all([
          readFile(path, 'utf8'),
          stat(path),
          git(folder, 'log', '-4', '--format=%h %s'),
          git(folder, 'status', '--porcelain'),
          git(folder, 'rev-list', '--count', 'main..HEAD'),
        ]);
        const fields = parse(body);
        const handoffDirty = edits.includes('handoffs/' + file + '.md');
        if (!handoffDirty) report(q, name, fields);
        return {
          name,
          branch,
          fields,
          log,
          edits: edits ? edits.split('\n').length : 0,
          pending: Number(count),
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
  return { agents, conflicts, checked: Date.now() };
}
