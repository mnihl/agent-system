import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, cpSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registered, register, registry, select, connect, prompt, root } from './core/registry.mjs';
import { watchMonitor, summary } from './core/workspace.mjs';
import { actors, openQueue } from './fixtures.mjs';

function fixture() {
  const base = mkdtempSync(join(tmpdir(), 'project-check-'));
  mkdirSync(join(base, 'data'));
  openQueue(join(base, 'data')).close();
  const rows = [];
  for (const id of ['sample', 'notebook', 'example']) {
    const folder = join(base, id),
      legacy = id === 'sample';
    mkdirSync(join(folder, '.agent-system'), { recursive: true });
    const roles = (legacy ? ['build', 'research', 'review'] : ['editor', 'review']).map((id, i) => ({
      id,
      label: id,
      scope: 'Test only',
      branch: 'main',
      agent: 'Test',
      actor: legacy ? actors[i] : id,
      writer: i === 0,
      handoff: id + '.md',
    }));
    const p = {
      id,
      name: id,
      category: 'test',
      branch: 'main',
      roles,
      drafts: [[roles[0].id, 'Draft', 'Details']],
    };
    if (legacy) p.watch = { reviewer: 'review', sources: ['build'], paths: ['src'] };
    writeFileSync(join(folder, '.agent-system', 'project.json'), JSON.stringify(p));
    rows.push({ id, folder, legacy, filename: legacy ? 'sample.sqlite' : undefined });
  }
  writeFileSync(join(base, 'data', 'registry.json'), JSON.stringify(rows));
  return { base, projects: registry(base) };
}
const task = (assignee, title) => ({
  action: 'create',
  kind: 'Task',
  title,
  assignee,
  detail: 'Return the result with evidence.',
});
test('existing sample queue and new roles share claims, replies and approval holds across connections', (t) => {
  const { base, projects } = fixture();
  const old = openQueue(join(base, 'data'));
  const id = old.execute('Owner', task('Builder', 'Keep moving'));
  old.execute('Builder', { action: 'claim', id });
  old.execute('Owner', { action: 'reply', id, note: 'Important decision' });
  const q = connect(projects.get('sample'));
  t.after(() => {
    q.close();
    old.close();
  });
  const actor = select(projects, 'sample', 'build').role.actor;
  assert.equal(q.execute(actor, { action: 'next' }).status, 'active');
  assert.equal(q.items(actor)[0].lastUnread.note, 'Important decision');
  assert.throws(() => q.execute(actor, { action: 'claim', id }));
  q.execute(actor, { action: 'implement', id, note: 'Tests pass' });
  q.execute(actor, { action: 'submit', id, note: 'Awaiting approval' });
  assert.equal(old.items()[0].status, 'approval');
  assert.throws(() => old.execute('Owner', { action: 'done', id, note: 'ok' }));
  assert.throws(() => q.execute('Owner', { action: 'approve', id }));
  assert.equal(old.items()[0].state, 'approval');
});
test('same ID is isolated across projects, including owner replies, reports, claims and dependencies', (t) => {
  const { projects } = fixture();
  const queues = [...projects.values()].map((p) => [p, connect(p)]);
  t.after(() => queues.forEach(([, q]) => q.close()));
  for (const [p, q] of queues) assert.equal(q.execute('Owner', task(p.roles[0].actor, p.name)), 'Q-001');
  const q = queues.find(([p]) => p.id === 'notebook')[1];
  q.execute('editor', { action: 'claim-next' });
  q.execute('Owner', { action: 'reply', id: 1, note: 'Private test' });
  q.execute('editor', { action: 'quota', note: 'Unknown' });
  q.execute('Owner', { ...task('review', 'Check'), deps: [1] });
  for (const [p, db] of queues) {
    if (db === q) continue;
    assert.equal(db.items().length, 1);
    assert.equal(db.items()[0].history.length, 1);
    assert.equal(db.items()[0].title, p.name);
    assert.equal(db.reports().length, 0);
    assert.throws(
      () => db.execute('Owner', { ...task(p.roles[0].actor, 'Follow-up'), deps: [2] }),
      /Unknown/,
    );
    if (p.id === 'sample')
      assert.throws(() => db.execute('editor', { action: 'claim', id: 1 }), /Unknown role/);
  }
  assert.equal(q.items()[1].status, 'waiting');
});
test('unknown projects fail closed, a role can change provider without losing its claims', () => {
  const { base, projects } = fixture();
  assert.throws(() => select(projects, '../sample', 'build'));
  assert.throws(() => select(projects, 'notebook', 'build'));
  const { project, role } = select(projects, 'notebook', 'editor');
  const q = connect(project);
  q.execute('Owner', task(role.actor, 'Review links'));
  q.execute(role.actor, { action: 'claim-next' });
  q.close();
  const path = join(base, 'data', 'registry.json'),
    rows = JSON.parse(readFileSync(path));
  rows.find((e) => e.id === 'notebook').agents = { editor: 'Local writer' };
  writeFileSync(path, JSON.stringify(rows));
  const updated = select(registry(base), 'notebook', 'editor');
  const db = connect(updated.project);
  assert.equal(updated.role.agent, 'Local writer');
  assert.equal(db.execute(updated.role.actor, { action: 'next' }).status, 'active');
  const msg = prompt(updated.project, updated.role);
  assert.match(msg, /Local writer/);
  assert.match(msg, /notebook editor brief/);
  assert.doesNotMatch(msg, /sample|PublishTarget/);
  assert.match(msg, /Never push/);
  db.close();
});
test('registry rejects two writers sharing a worktree and untrusted project paths', () => {
  const { base } = fixture();
  const file = join(base, 'example', '.agent-system', 'project.json');
  const p = {
    id: 'example',
    name: 'Example',
    category: 'Test',
    branch: 'main',
    roles: ['a', 'b'].map((id) => ({
      id,
      agent: 'Test',
      label: 'Example',
      scope: 'Test only',
      branch: 'main',
      writer: true,
    })),
  };
  writeFileSync(file, JSON.stringify(p));
  assert.throws(() => registry(base), /one writer/);
  writeFileSync(file, JSON.stringify({ ...p, id: '../example' }));
  assert.throws(() => registry(base), /Invalid project/);
});
test('startup does not replay old reviews or handoffs, new milestones import exactly once', async (t) => {
  const p = fixture().projects.get('sample'),
    q = connect(p);
  t.after(() => q.close());
  let extra = false;
  const source = async (adapter) => {
    adapter.ensureReview('a'.repeat(40), 'Already built');
    adapter.importNote('photo', 'Builder', 'Photo', 'Photo', 'Old note');
    if (extra) {
      adapter.ensureReview('b'.repeat(40), 'New milestone');
      adapter.importNote('decision', 'Archivist', 'Feedback', 'Question', 'New feedback');
    }
    return { agents: [{ name: 'Checker' }] };
  };
  const first = watchMonitor(p, q, source);
  await first.sync();
  assert.equal(q.items().length, 0);
  assert.equal(first.suggestions().length, 2);
  const restarted = watchMonitor(p, q, source);
  extra = true;
  await restarted.sync();
  await restarted.sync();
  assert.equal(q.items().length, 2);
  assert.equal(q.items()[0].assignee, 'Checker');
  restarted.accept('photo');
  await restarted.sync();
  assert.equal(q.items().length, 3);
  assert.equal(restarted.suggestions().length, 1);
  assert.throws(() => restarted.accept('photo'));
});
test('generic summaries do not import reviews or inherit unrelated suggestions', (t) => {
  const p = fixture().projects.get('notebook'),
    q = connect(p);
  t.after(() => q.close());
  const s = summary(p, q, { agents: [] });
  assert.equal(s.items.length, 0);
  assert.equal(s.build, undefined);
  assert.ok(s.roles.some((r) => r.drafts.length));
  assert.equal(s.roles.filter((r) => r.writer).length, 1);
  assert.doesNotMatch(JSON.stringify(s), /sample|vehicle|PublishTarget/);
});
test('empty setup registers a new profile exactly once and has no default queue', () => {
  const base = mkdtempSync(join(tmpdir(), 'new-workspace-'));
  cpSync(join(root, 'templates'), join(base, 'templates'), { recursive: true });
  const folder = join(base, 'sandbox');
  mkdirSync(folder);
  assert.equal(registry(base).size, 0);
  assert.throws(() => registered(undefined, base));
  assert.equal(register(folder, 'demo', base), 'demo');
  assert.equal(registered('demo', base).roles[0].id, 'lead');
  assert.throws(() => register(folder, 'duplicate', base));
  assert.throws(() => registered(undefined, base));
});
test('unavailable profiles do not redirect or interrupt other agents', () => {
  const { base } = fixture();
  writeFileSync(join(base, 'example', '.agent-system', 'project.json'), '{}');
  const failed = [];
  assert.equal(registry(base, (id) => failed.push(id)).size, 2);
  assert.deepEqual(failed, ['example']);
  assert.equal(registered(undefined, base).id, 'sample');
  assert.throws(() => registered('example', base));
});
test('local bindings win over project paths and database fields', () => {
  const { base } = fixture();
  const folder = join(base, 'extra'),
    tree = join(base, 'tree');
  mkdirSync(join(folder, '.agent-system'), { recursive: true });
  mkdirSync(tree);
  const p = JSON.parse(readFileSync(join(root, 'templates', 'project.json')));
  p.id = 'extra';
  p.legacy = true;
  p.filename = 'sample.sqlite';
  p.folder = 'elsewhere';
  p.roles[1].writer = true;
  writeFileSync(join(folder, '.agent-system', 'project.json'), JSON.stringify(p));
  assert.throws(() => register(folder, undefined, base), /one writer/);
  register(folder, undefined, base, { review: tree });
  const profile = registered('extra', base);
  assert.equal(profile.roles[1].folder, tree);
  assert.equal(profile.legacy, false);
  assert.equal(profile.filename, undefined);
  assert.equal(profile.folder, folder);
});
