import {
  readFileSync,
  existsSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { join, resolve, dirname, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createQueue } from './queue.mjs';
export const root = dirname(import.meta.dirname);
const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const valid = (s) =>
  typeof s === 'string' &&
  /^[a-z][a-z0-9-]{0,48}$/.test(s) &&
  !['owner', 'plan', 'projects', 'constructor', 'prototype'].includes(s);
const branch = (s) => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9/_-]*$/.test(s) && !s.includes('..');
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
const label = (s) => typeof s === 'string' && s.trim();
const configPath = (dir) => join(dir, '.agent-system', 'project.json');
const registryPath = (base) => join(base, 'data', 'registry.json');
function entries(base) {
  const path = registryPath(base);
  const rows = existsSync(path) ? read(path) : [];
  check(Array.isArray(rows), 'Expected registry entries.');
  const ids = new Set(),
    folders = new Set(),
    files = new Set();
  for (const e of rows) {
    check(valid(e.id) && !ids.has(e.id) && isAbsolute(e.folder), 'Invalid or duplicate project ID.');
    const folder = resolve(e.folder).toLowerCase();
    check(!folders.has(folder), 'A folder can only be registered once.');
    ids.add(e.id);
    folders.add(folder);
    if (e.filename) {
      check(
        /^[a-z0-9-]+\.sqlite$/.test(e.filename) && !files.has(e.filename),
        'Invalid or duplicate database binding.',
      );
      files.add(e.filename);
    }
    if (e.baseline)
      check(/^[a-z0-9-]+\.json$/.test(e.baseline) && e.baseline !== 'registry.json', 'Invalid baseline.');
  }
  check(rows.filter((e) => e.legacy).length <= 1, 'Only one compatibility endpoint is allowed.');
  return rows;
}
function loadProject(e, base) {
  const p = read(configPath(e.folder));
  check(
    p.id === e.id &&
      valid(p.id) &&
      label(p.name) &&
      label(p.category) &&
      branch(p.branch) &&
      Array.isArray(p.roles) &&
      p.roles.length,
    'Invalid project configuration for ' + e.id,
  );
  // Only a local registration can select a database, worktree path or compatibility endpoint.
  p.folder = e.folder;
  p.data = join(base, 'data');
  p.legacy = !!e.legacy;
  p.filename = e.filename;
  p.visitKey = e.visitKey;
  p.baseline = join(p.data, e.baseline || p.id + '-observed.json');
  const roles = new Set(),
    actors = new Set(['owner', 'plan']),
    writers = new Set();
  for (const role of p.roles) {
    check(
      valid(role.id) &&
        !roles.has(role.id) &&
        label(role.label) &&
        label(role.scope) &&
        typeof role.writer === 'boolean' &&
        branch(role.branch),
      'Invalid role in ' + p.id,
    );
    role.actor = role.actor ?? role.id;
    check(
      /^[a-zA-Z][a-zA-Z0-9-]{0,48}$/.test(role.actor) && !actors.has(role.actor.toLowerCase()),
      'Invalid or duplicate queue identity.',
    );
    actors.add(role.actor.toLowerCase());
    roles.add(role.id);
    role.agent = e.agents?.[role.id] ?? role.agent;
    check(label(role.agent), 'Missing provider for ' + role.id);
    role.folder = e.worktrees?.[role.id] || e.folder;
    check(isAbsolute(role.folder), 'Use absolute paths in the local registry.');
    if (role.handoff)
      check(
        !isAbsolute(role.handoff) &&
          !role.handoff.split(/[\\/]/).includes('..') &&
          role.handoff.endsWith('.md'),
        'Invalid handoff path.',
      );
    if (role.writer) {
      const key = (existsSync(role.folder) ? realpathSync(role.folder) : resolve(role.folder)).toLowerCase();
      check(!writers.has(key), 'Only one writer per folder in ' + p.id);
      writers.add(key);
    }
  }
  for (const r of p.roles)
    check(!p.roles.some((x) => x !== r && x.actor.toLowerCase() === r.id), 'Ambiguous role alias.');
  for (const k of [...Object.keys(e.agents || {}), ...Object.keys(e.worktrees || {})])
    check(roles.has(k), 'Unknown role override ' + k);
  for (const [role, title, detail] of p.drafts || [])
    check(roles.has(role) && label(title) && label(detail), 'Invalid proposal.');
  if (p.legacy) check(p.watch, 'Compatibility dashboard requires a watch profile.');
  if (p.watch) {
    check(
      p.roles.every((r) => r.handoff),
      'Each watched role needs a handoff.',
    );
    check(
      !p.watch.implementers ||
        (Array.isArray(p.watch.implementers) && p.watch.implementers.every((id) => roles.has(id))),
      'Unknown implementation role.',
    );
    check(
      !p.watch.skipNotes || (Array.isArray(p.watch.skipNotes) && p.watch.skipNotes.every(label)),
      'Invalid handoff exclusions.',
    );
    check(!p.watch.ignored || Array.isArray(p.watch.ignored), 'Invalid ignored paths.');
    check(
      roles.has(p.watch.reviewer) &&
        Array.isArray(p.watch.sources) &&
        p.watch.sources.every((id) => roles.has(id)) &&
        p.watch.sources.length,
      'Unknown review roles.',
    );
    check(
      Array.isArray(p.watch.paths) &&
        p.watch.paths.length &&
        p.watch.paths.every((v) => label(v) && !isAbsolute(v) && !v.startsWith(':') && !v.includes('..')),
      'Invalid review paths.',
    );
  }
  return p;
}
export function registry(base = root, onError) {
  const projects = new Map();
  for (const e of entries(base)) {
    try {
      projects.set(e.id, loadProject(e, base));
    } catch (err) {
      if (!onError) throw err;
      onError(e.id, err);
    }
  }
  return projects;
}
export function registered(id, base = root) {
  const record = entries(base).find((e) => (id === undefined ? e.legacy : e.id === id));
  check(
    record,
    id === undefined
      ? 'No default compatibility project configured. Use work.mjs projects.'
      : 'Unknown project. Use work.mjs projects.',
  );
  return loadProject(record, base);
}
export function register(folder, initId, base = root, worktrees = {}) {
  const dir = realpathSync(folder);
  check(statSync(dir).isDirectory(), 'Choose a project directory.');
  const rows = entries(base);
  check(
    !rows.some((e) => resolve(e.folder).toLowerCase() === dir.toLowerCase()),
    'Folder already registered.',
  );
  if (initId !== undefined) {
    check(valid(initId) && !rows.some((r) => r.id === initId), 'Choose a unique lowercase project ID.');
    check(!existsSync(configPath(dir)), 'Existing project profile. Register it without --init.');
    const sample = read(join(base, 'templates', 'project.json'));
    sample.id = sample.name = initId;
    mkdirSync(dirname(configPath(dir)), { recursive: true });
    writeFileSync(configPath(dir), JSON.stringify(sample, null, 2) + '\n', { flag: 'wx' });
  }
  const key = read(configPath(dir)).id;
  check(valid(key) && !rows.some((e) => e.id === key), 'Invalid or duplicate project ID.');
  const e = { id: key, folder: dir };
  if (Object.keys(worktrees).length) e.worktrees = worktrees;
  loadProject(e, base);
  const path = registryPath(base);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + '.' + randomUUID();
  writeFileSync(tmp, JSON.stringify([...rows, e], null, 2) + '\n', { flag: 'wx' });
  renameSync(tmp, path);
  return key;
}
export function select(projects, id, roleId) {
  const project = projects.get(id);
  check(project, 'Unknown project. Use work.mjs projects.');
  const role = project.roles.find((r) => r.id === roleId);
  check(role, 'Choose a role from ' + project.id + ': ' + project.roles.map((r) => r.id).join(', '));
  return { project, role };
}
export function connect(p) {
  const dir = p.filename ? p.data : join(p.data, 'projects', p.id);
  if (p.filename)
    check(
      existsSync(join(dir, p.filename)),
      'Bound database missing. Restore the existing data before starting.',
    );
  return createQueue(dir, {
    actors: p.roles.map((r) => r.actor),
    filename: p.filename || 'queue.sqlite',
    reviewer: p.roles.find((r) => r.id === (p.watch?.reviewer || 'review'))?.actor,
    reviewLabel: p.watch?.label || 'Verify changes',
  });
}
export function prompt(p, r) {
  const command = 'node "' + join(root, 'work.mjs') + '" ' + p.id + ' ' + r.id;
  return (
    'Work as ' +
    r.agent +
    ' in the ' +
    r.label +
    ' role for ' +
    p.name +
    '. Open ' +
    r.folder +
    ' on ' +
    r.branch +
    '. Read ' +
    join(root, 'AGENTS.md') +
    ' and ' +
    configPath(p.folder) +
    '. ' +
    (p.guide ? 'Read ' + join(p.folder, p.guide) + '. ' : '') +
    (r.handoff ? 'Check ' + join(r.folder, r.handoff) + '. ' : '') +
    (p.instructions || '') +
    '\n\n' +
    r.scope +
    ' ' +
    (r.writer
      ? 'Verify the previous writer has stopped. Inspect Git status and diffs and preserve all current edits.'
      : 'Read-only role. Return findings in the queue. Do not edit files.') +
    '\n\nRun in PowerShell\n' +
    command +
    ' brief\n' +
    command +
    ' inbox\n\nRespect current priorities. Claim only approved work within this project. Report progress and blockers here. Leave changes uncommitted. Ask for explicit approval per specific commit and separately for every merge or sync. Never push, publish, deploy, add agent credit or modify another writer’s checkout.'
  );
}
