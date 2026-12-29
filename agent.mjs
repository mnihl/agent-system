import { identify, kinds } from './core/queue.mjs';
import { registered, connect } from './core/registry.mjs';
import { peek, board, resolveEvidence } from './core/workspace.mjs';
const project = registered();
const roles = [...project.roles.map((r) => r.actor), 'Owner'];
function match(s, group) {
  return group.find((x) => x.toLowerCase() === s?.toLowerCase());
}
const [name, action, ...args] = process.argv.slice(2);
const actor = match(name, roles.slice(0, -1));
if (!actor || !action) {
  console.log(
    'Use node agent.mjs <actor> brief|inbox|list|next|claim-next|show|create|claim|progress|quota|reply|block|resume|implement|submit|revise|link|pass|done|cancel|read. See AGENTS.md.',
  );
  process.exitCode = 1;
} else {
  const q = connect(project);
  try {
    const [id, ...rest] = args;
    let result;
    if (
      !project.roles.find((r) => r.actor === actor).writer &&
      ['implement', 'submit', 'link'].includes(action)
    )
      throw Error('Read-only role. Return findings to the writer.');
    if (action === 'brief') {
      const snapshot = await peek(project, q);
      const { build, backlog, items } = board(project, q, snapshot, actor);
      const a = snapshot.agents.find((a) => a.name === actor);
      result = {
        main: snapshot.main,
        instructions: project.instructions,
        build,
        branch: a.branch,
        head: a.head,
        edits: a.edits,
        missing: a.missing,
        handoff: a.stale ? 'May predate a commit. Verify against Git.' : 'Check handoff and working tree.',
        ...backlog.find((b) => b.name === actor),
        drafts: undefined,
        work: items
          .filter((t) => t.assignee === actor && !['done', 'cancelled'].includes(t.state))
          .map((t) => [t.key, t.status, t.title, t.evidence]),
      };
    } else if (action === 'link' || action === 'pass') {
      const [ref, ...words] = rest;
      const sha = await resolveEvidence(
        project,
        project.roles.find((r) => r.actor === actor),
        ref,
        action === 'pass',
      );
      result = q.execute(actor, { action, id, sha, note: words.join(' ') });
    } else if (action === 'list' || action === 'inbox') {
      const showAll = action === 'list' && args.includes('--all');
      const clip = (s) => (s && s.length > 220 ? `${s.slice(0, 217)}...` : s);
      result = q
        .items(actor)
        .filter((t) =>
          action === 'list'
            ? showAll || !['done', 'cancelled'].includes(t.state)
            : t.unread || (t.assignee === actor && !['done', 'cancelled'].includes(t.state)),
        )
        .map((t) => ({
          id: t.key,
          from: t.sender,
          to: t.assignee,
          kind: t.kind,
          title: t.title,
          priority: t.priority,
          status: t.status,
          review: t.review,
          commit: t.commit,
          waiting: t.waiting,
          unread: t.unread,
          last: clip((t.lastUnread || t.history.at(-1)).note),
          progress: ['done', 'cancelled'].includes(t.state)
            ? undefined
            : clip(t.history.findLast((e) => e.action === 'progress')?.note),
        }));
    } else if (action === 'quota') {
      result = q.execute(actor, { action, note: args.join(' ') });
    } else if (action === 'show') {
      result = q.items(actor).find((t) => t.id === identify(id));
      if (!result) throw Error('Unknown ID');
    } else if (action === 'create') {
      const [to, type, priority, title, detail, ...deps] = args;
      result = q.execute(actor, {
        action,
        assignee: match(to, roles),
        kind: match(type, kinds),
        priority,
        title,
        detail,
        deps,
      });
    } else result = q.execute(actor, { action, id, note: rest.join(' ') });
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    q.close();
  }
}
