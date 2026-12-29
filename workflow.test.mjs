import test from 'node:test';
import assert from 'node:assert/strict';
import { openQueue } from './fixtures.mjs';
const project = {
  branch: 'main',
  roles: [{ id: 'build', actor: 'Builder' }],
  drafts: [
    ['build', 'A', 'First'],
    ['build', 'B', 'Second'],
  ],
};
const plan = (items, snap) => makePlan(items, snap, project);
import { plan as makePlan } from './planning.mjs';
import { resolveEvidence } from './core/workspace.mjs';
import { parse } from './status.mjs';
const a = 'a'.repeat(40),
  b = 'b'.repeat(40);
const spec = {
  action: 'create',
  kind: 'Task',
  title: 'Build a door',
  detail: 'Check entry',
  assignee: 'Builder',
};
function setup(t) {
  const q = openQueue(':memory:');
  t.after(() => q.close());
  return q;
}
test('delivery, Git integration and independent verification remain distinct', (t) => {
  const q = setup(t);
  const id = q.execute('Owner', spec);
  const cmd = (action, sha) => q.execute('Builder', { action, id, sha, note: 'Door works, test 1 passed' });
  cmd('claim');
  cmd('implement');
  assert.throws(() => cmd('link', a), /submitted/);
  cmd('submit');
  assert.throws(() => cmd('done'), /ready/);
  assert.throws(() => q.execute('Owner', { action: 'link', id, sha: a, note: 'ok' }));
  assert.equal(q.items()[0].status, 'approval');
  cmd('link', a);
  const review = q.ensureReview(a, 'Test door');
  assert.equal(q.ensureReview(a, 'Another branch, same commit'), review);
  const read = (integrated = []) =>
    plan(q.items(), { agents: [{ name: 'Checker', branch: 'main', buildHash: a }], main: b, integrated });
  const row = () => read().items.find((t) => t.commit === a);
  assert.match(row().evidence, /Outside main.*QA pending/);
  q.execute('Checker', { action: 'claim', id: review });
  assert.throws(() => q.execute('Checker', { action: 'done', id: review, note: 'ok' }), /pass/);
  assert.throws(() => q.execute('Builder', { action: 'pass', id: review, sha: a, note: 'ok' }));
  assert.throws(() => q.execute('Checker', { action: 'pass', id: review, sha: b, note: 'ok' }));
  q.execute('Checker', { action: 'pass', id: review, sha: a, note: 'Checks passed at qa/test.md' });
  assert.match(row().evidence, /Outside main.*Verified/);
  assert.match(read([a]).items.find((t) => t.commit).evidence, /Integrated.*Verified/);
  assert.equal(read([a]).build.status, 'Verified');
  assert.notEqual(q.ensureReview(b, 'A newer milestone'), review);
});
test('review can be sent back and a declared dependency stays gated until linked', (t) => {
  const q = setup(t);
  const id = q.execute('Owner', spec);
  q.execute('Builder', {
    ...spec,
    title: 'Check it',
    assignee: 'Archivist',
    detail: 'Depends on Q-001\nCompare sources',
  });
  for (const action of ['claim', 'implement', 'submit'])
    q.execute('Builder', { action, id, note: 'Details' });
  assert.equal(q.execute('Archivist', { action: 'next' }), null);
  q.execute('Owner', { action: 'revise', id, note: 'Check clearance' });
  assert.equal(q.items()[0].status, 'ready');
  for (const action of ['claim', 'implement', 'submit', 'link'])
    q.execute('Builder', { action, id, sha: a, note: 'Details' });
  assert.equal(q.execute('Archivist', { action: 'next' }).status, 'ready');
});
test('obsolete imports can be filed and restored without answering or breaking dependencies', (t) => {
  const q = setup(t);
  q.importNote('1', 'Builder', 'Feedback', 'Old', 'First version');
  const snapshot = { agents: [{ name: 'Builder', fields: { Owner: 'Revised request' } }] };
  const group = () => plan(q.items(), snapshot).items[0].group;
  assert.equal(group(), 'Possibly outdated');
  q.execute('Owner', { action: 'archive', id: 1 });
  assert.equal(group(), 'Archived');
  assert.equal(q.items()[0].state, 'open');
  q.execute('Owner', { action: 'restore', id: 1 });
  q.execute('Owner', { ...spec, deps: [1] });
  assert.equal(group(), 'Decisions and blockers');
  assert.throws(() => q.execute('Owner', { action: 'archive', id: 1 }), /open task/);
  assert.equal(q.items()[0].result, '');
});
test('backlog flags a resolved blocker but leaves the decision to resume with the agent', (t) => {
  const q = setup(t);
  const id = q.execute('Owner', spec);
  q.execute('Builder', { action: 'block', id, note: 'Waiting on Q-002' });
  q.execute('Builder', { ...spec, assignee: 'Archivist' });
  q.execute('Archivist', { action: 'done', id: 2, note: 'Existing evidence' });
  const result = plan(q.items(), { agents: [{ name: 'Builder', behind: 2 }] });
  assert.match(result.backlog[0].hints.join(' '), /behind.*Q-002 finished/);
  assert.equal(result.backlog[0].drafts.length, 2);
  assert.equal(q.items()[0].state, 'blocked');
});
test('Git refs must be hashes and old handoff sections do not create requests', async () => {
  await assert.rejects(resolveEvidence({}, {}, '--help'), /hash/);
  assert.deepEqual(parse('# Header\n- State — Fresh\n## Old\n- Owner — Approve'), { State: 'Fresh' });
});
