import test from 'node:test';
import assert from 'node:assert/strict';
import { openQueue } from './queue.mjs';
import { plan } from './planning.mjs';
import { parse, resolveCommit } from './status.mjs';
const a = 'a'.repeat(40),
  b = 'b'.repeat(40);
const spec = {
  action: 'create',
  kind: 'Task',
  title: 'Build a door',
  detail: 'Check entry',
  assignee: 'Claude',
};
function setup(t) {
  const q = openQueue(':memory:');
  t.after(() => q.close());
  return q;
}
test('delivery, Git integration and independent verification remain distinct', (t) => {
  const q = setup(t);
  const id = q.execute('Owner', spec);
  const cmd = (action, sha) => q.execute('Claude', { action, id, sha, note: 'Door works, test 1 passed' });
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
    plan(q.items(), { agents: [{ name: 'Codex', gameHash: a }], main: b, integrated });
  const row = () => read().items.find((t) => t.commit === a);
  assert.match(row().evidence, /Outside main.*QA pending/);
  q.execute('Codex', { action: 'claim', id: review });
  assert.throws(() => q.execute('Codex', { action: 'done', id: review, note: 'ok' }), /pass/);
  assert.throws(() => q.execute('Claude', { action: 'pass', id: review, sha: a, note: 'ok' }));
  assert.throws(() => q.execute('Codex', { action: 'pass', id: review, sha: b, note: 'ok' }));
  q.execute('Codex', { action: 'pass', id: review, sha: a, note: 'Checks passed at qa/test.md' });
  assert.match(row().evidence, /Outside main.*Verified/);
  assert.match(read([a]).items.find((t) => t.commit).evidence, /Integrated.*Verified/);
  assert.equal(read([a]).build.status, 'Verified');
  assert.notEqual(q.ensureReview(b, 'A newer milestone'), review);
});
test('review can be sent back and a declared dependency stays gated until linked', (t) => {
  const q = setup(t);
  const id = q.execute('Owner', spec);
  q.execute('Claude', {
    ...spec,
    title: 'Check it',
    assignee: 'Gemini',
    detail: 'Depends on Q-001\nCompare sources',
  });
  for (const action of ['claim', 'implement', 'submit']) q.execute('Claude', { action, id, note: 'Details' });
  assert.equal(q.execute('Gemini', { action: 'next' }), null);
  q.execute('Owner', { action: 'revise', id, note: 'Check clearance' });
  assert.equal(q.items()[0].status, 'ready');
  for (const action of ['claim', 'implement', 'submit', 'link'])
    q.execute('Claude', { action, id, sha: a, note: 'Details' });
  assert.equal(q.execute('Gemini', { action: 'next' }).status, 'ready');
});
test('obsolete imports can be filed and restored without answering or breaking dependencies', (t) => {
  const q = setup(t);
  q.importNote('1', 'Claude', 'Feedback', 'Old', 'First version');
  const snapshot = { agents: [{ name: 'Claude', fields: { Owner: 'Revised request' } }] };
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
  q.execute('Claude', { action: 'block', id, note: 'Waiting on Q-002' });
  q.execute('Claude', { ...spec, assignee: 'Gemini' });
  q.execute('Gemini', { action: 'done', id: 2, note: 'Existing evidence' });
  const result = plan(q.items(), { agents: [{ name: 'Claude', behind: 2 }] });
  assert.match(result.backlog[0].hints.join(' '), /behind.*Q-002 finished/);
  assert.equal(result.backlog[0].drafts.length, 2);
  assert.equal(q.items()[0].state, 'blocked');
});
test('Git refs must be hashes and old handoff sections do not create requests', async () => {
  await assert.rejects(resolveCommit('Claude', '--help'), /hash/);
  assert.deepEqual(parse('# Header\n- State — Fresh\n## Old\n- Owner — Approve'), { State: 'Fresh' });
});
