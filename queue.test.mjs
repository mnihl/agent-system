import test from 'node:test';
import assert from 'node:assert/strict';
import { openQueue } from './fixtures.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const base = {
  action: 'create',
  kind: 'Request',
  assignee: 'Archivist',
  title: 'Check canopy',
  detail: 'Return the height range',
};
const setup = (t) => {
  const q = openQueue(':memory:');
  t.after(() => q.close());
  return q;
};
test('work is ordered, dependency gates actually prevent early work', (t) => {
  const q = setup(t);
  const first = q.execute('Builder', base);
  const second = q.execute('Owner', {
    ...base,
    title: 'Build canopy',
    assignee: 'Builder',
    deps: [first],
    priority: 1,
  });
  q.execute('Owner', { ...base, title: 'Backup', assignee: 'Builder', priority: 3 });
  assert.throws(() => q.execute('Builder', { action: 'claim', id: second }), /ready/);
  assert.equal(q.execute('Builder', { action: 'next' }).title, 'Backup');
  assert.throws(() => q.execute('Owner', { action: 'cancel', id: first, note: 'blocked' }), /downstream/);
  q.execute('Archivist', { action: 'done', id: first, note: 'docs/route.md, abc123' });
  const next = q.execute('Builder', { action: 'claim-next' });
  assert.equal(next.key, second);
  assert.equal(next.status, 'active');
  assert.throws(() => q.execute('Builder', { action: 'claim-next' }), /already an active/);
  assert.equal(q.execute('Builder', { action: 'next' }).key, second);
  assert.equal(q.items().find((t) => t.key === second).unread, false);
  assert(q.items('Builder').find((i) => i.key === first).unread);
});
test('blocked work falls back, priority and retry, replies and stale writes', (t) => {
  const q = setup(t);
  const id = q.execute('Builder', base);
  q.execute('Owner', { ...base, title: 'Next' });
  q.execute('Archivist', { action: 'claim', id });
  q.execute('Archivist', { action: 'block', id, note: 'Need owner feedback' });
  assert.equal(q.execute('Archivist', { action: 'next' }).title, 'Next');
  q.execute('Owner', { action: 'priority', id, note: '1' });
  q.execute('Owner', { action: 'resume', id, note: 'Received' });
  assert.equal(q.execute('Archivist', { action: 'next' }).key, id);
  assert.throws(() => q.execute('Owner', { action: 'reply', id, version: 1, note: 'old' }), /changed/);
  q.execute('Owner', { action: 'reply', id, note: 'Read the update' });
  assert(q.items('Archivist')[0].unread);
  q.execute('Archivist', { action: 'read', id });
  assert(!q.items('Archivist')[0].unread);
});
test('starter tasks notify the assignee and only send replies back to the owner', (t) => {
  const q = setup(t);
  const id = q.execute('Plan', base);
  assert.equal(q.items()[0].unread, false);
  assert.equal(q.items('Archivist')[0].unread, true);
  q.execute('Archivist', { action: 'claim-next' });
  assert.throws(() => q.execute('Archivist', { action: 'claim-next' }), /already an active/);
  assert.equal(q.items()[0].unread, false);
  q.execute('Archivist', { action: 'reply', id, note: 'Source found' });
  assert.equal(q.items()[0].unread, true);
  q.execute('Owner', { action: 'read', id });
  assert.equal(q.items()[0].unread, false);
});
test('progress is quiet and keeps replies, approvals and in-flight owner edits intact', (t) => {
  const q = setup(t);
  const id = q.execute('Plan', base);
  const report = { action: 'progress', id, note: 'Checked the roof. Next compare the glass.' };
  assert.throws(() => q.execute('Archivist', report), /active/);
  const task = q.execute('Archivist', { action: 'claim', id });
  assert.throws(() => q.execute('Builder', report), /assignee/);
  q.execute('Archivist', report);
  assert.equal(q.items()[0].unread, false);
  q.execute('Owner', { action: 'reply', id, version: task.version, note: 'Check both sides' });
  q.execute('Archivist', report);
  assert.equal(q.items('Archivist')[0].lastUnread.note, 'Check both sides');
  q.execute('Archivist', { action: 'reply', id, note: 'Can you confirm the position?' });
  q.execute('Archivist', report);
  assert.equal(q.items()[0].lastUnread.note, 'Can you confirm the position?');
  assert.equal(q.items()[0].status, 'active');
  q.execute('Archivist', { action: 'done', id, note: 'Checked both platforms.' });
  assert.throws(() => q.execute('Archivist', report), /closed/);
});
test('progress on a peer request does not alert the requester or release dependent work', (t) => {
  const q = setup(t);
  const id = q.execute('Builder', base);
  q.execute('Owner', { ...base, assignee: 'Builder', deps: [id] });
  q.execute('Archivist', { action: 'claim', id });
  q.execute('Builder', { action: 'read', id });
  q.execute('Archivist', { action: 'progress', id, note: 'Checking a photograph' });
  assert.equal(q.items('Builder')[0].unread, false);
  assert.equal(q.execute('Builder', { action: 'next' }), null);
});
test('off-queue work and observed quota survive restart without creating a ticket', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'queue-reports-'));
  const q = openQueue(dir);
  const off = { action: 'progress', id: '-', note: 'Finishing the current walk' };
  q.execute('Builder', off);
  q.execute('Builder', { action: 'quota', note: 'Unknown' });
  q.execute('Builder', { action: 'quota', note: '20% remaining' });
  assert.throws(() => q.execute('Owner', off), /agents/);
  assert.throws(() => q.execute('Builder', { ...off, note: '' }), /plain text/);
  q.close();
  const restored = openQueue(dir);
  t.after(() => restored.close());
  assert.deepEqual(
    restored.reports().map((r) => r.note),
    [off.note, '20% remaining'],
  );
  assert.equal(restored.items().length, 0);
  restored.execute('Plan', { ...base, assignee: 'Builder' });
  restored.execute('Builder', { action: 'claim-next' });
  assert.throws(() => restored.execute('Builder', off), /active task/);
  assert.deepEqual(
    restored.reports().map((r) => r.kind),
    ['quota'],
  );
});
test('deduplicate handoff imports and owner responses', (t) => {
  const q = setup(t);
  for (let i = 0; i < 2; i++) q.importNote('photo-key', 'Archivist', 'Photo', 'Shopfront', 'Please confirm.');
  assert.equal(q.items().length, 1);
  q.execute('Owner', { action: 'done', id: 1, note: 'Use estimate' });
  assert(q.items('Archivist')[0].unread);
  assert.equal(q.items()[0].result, 'Use estimate');
  assert.throws(() => q.execute('Owner', { action: 'done', id: 1, note: 'again' }), /closed/);
});
test('reject bad references, duplicate work and unassigned completions', (t) => {
  const q = setup(t);
  const id = q.execute('Builder', base);
  assert.throws(() => q.execute('Builder', { ...base, deps: [800] }), /Unknown/);
  assert.throws(() => q.execute('Checker', base), /already/);
  assert.throws(() => q.execute('Builder', { action: 'done', id, note: 'test' }), /assignee/);
  assert.throws(() => q.execute('Archivist', { action: 'done', id, note: '' }), /plain text/);
  assert.equal(q.items().length, 1);
});
test('two processes racing for one claim and a subsequent restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'queue-check-'));
  const q = openQueue(folder);
  q.execute('Builder', base);
  q.close();
  const js =
    "import {openQueue} from './fixtures.mjs';const q=openQueue(process.argv[1]);q.execute('Archivist',{action:'claim',id:1});q.close()";
  const claim = () =>
    promisify(execFile)(process.execPath, ['--input-type=module', '-e', js, folder], {
      cwd: import.meta.dirname,
    });
  const results = await Promise.allSettled([claim(), claim()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(results.find((r) => r.status === 'rejected').reason.message, /ready/);
  const restored = openQueue(folder);
  assert.equal(restored.execute('Archivist', { action: 'next' }).status, 'active');
  assert.equal(restored.items()[0].history.length, 2);
  restored.close();
});
