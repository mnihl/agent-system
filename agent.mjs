import { openQueue, identify, roles, kinds } from './queue.mjs';
function match(s, group) {
  return group.find((x) => x.toLowerCase() === s?.toLowerCase());
}
const [name, action, ...args] = process.argv.slice(2);
const actor = match(name, roles.slice(0, 3));
if (!actor || !action) {
  console.log(
    'Use node agent.mjs Claude|Gemini|Codex inbox|list|next|claim-next|show|create|claim|progress|quota|reply|block|resume|done|cancel|read. See AGENTS.md.',
  );
  process.exitCode = 1;
} else {
  const q = openQueue();
  try {
    const [id, ...rest] = args;
    let result;
    if (action === 'list' || action === 'inbox') {
      result = q
        .items(actor)
        .filter(
          (t) =>
            action === 'list' ||
            t.unread ||
            (t.assignee === actor && !['done', 'cancelled'].includes(t.state)),
        )
        .map((t) => ({
          id: t.key,
          from: t.sender,
          to: t.assignee,
          kind: t.kind,
          title: t.title,
          priority: t.priority,
          status: t.status,
          waiting: t.waiting,
          unread: t.unread,
          last: (t.lastUnread || t.history.at(-1)).note,
          progress: t.history.findLast((e) => e.action === 'progress')?.note,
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
