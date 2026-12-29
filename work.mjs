import { registered, registry, select, connect, prompt } from './core/registry.mjs';
import { board, peek, resolveEvidence } from './core/workspace.mjs';
import { identify, kinds } from './core/queue.mjs';
const match = (name, list) => list.find((v) => v.toLowerCase() === name?.toLowerCase());
async function run() {
  const [projectId, roleId, action, ...args] = process.argv.slice(2);
  if (projectId === 'projects')
    return [...registry(undefined, (id, err) => console.error(id, err.message)).values()].map((p) => ({
      project: p.id,
      roles: p.roles.map((r) => r.id + ' · ' + r.agent),
    }));
  const p = registered(projectId || '');
  const { role: r } = select(new Map([[p.id, p]]), projectId, roleId);
  if (action === 'prompt') return prompt(p, r);
  if (
    ![
      'brief',
      'show',
      'list',
      'inbox',
      'next',
      'claim-next',
      'claim',
      'create',
      'progress',
      'quota',
      'reply',
      'read',
      'resume',
      'block',
      'implement',
      'submit',
      'link',
      'pass',
      'revise',
      'done',
      'cancel',
    ].includes(action)
  )
    throw Error(
      'Use work.mjs projects or work.mjs <project> <role> brief|inbox|next|show|... See README.md.',
    );
  const actor = r.actor,
    q = connect(p);
  try {
    const [id, ...rest] = args;
    if (action === 'brief') {
      const snapshot = await peek(p, q);
      const { backlog, build, items } = board(p, q, snapshot, actor);
      const git = snapshot.agents.find((a) => a.name === actor);
      return {
        project: p.id,
        role: r.id,
        agent: r.agent,
        folder: r.folder,
        branch: git?.branch,
        head: git?.head,
        edits: git?.edits,
        behind: git?.behind,
        scope: r.scope,
        instructions: p.instructions,
        writer: r.writer,
        warning:
          git?.mismatch || git?.missing
            ? 'Check workspace before starting'
            : git?.stale
              ? 'Handoff may predate Git'
              : undefined,
        approvals:
          'Ask before each commit. Separate approval for each merge or sync. Owner alone pushes and deploys.',
        build,
        ...backlog.find((b) => b.name === actor),
        drafts: undefined,
        open: items
          .filter((t) => t.assignee === actor && !['done', 'cancelled'].includes(t.state))
          .map((t) => [t.key, t.status, t.title, t.evidence]),
      };
    }
    if (action === 'show') {
      const t = q.items(actor).find((t) => t.id === identify(id));
      if (!t) throw Error('Unknown ID in ' + p.id);
      return t;
    }
    if (['list', 'inbox'].includes(action)) {
      return q
        .items(actor)
        .filter((t) => {
          const open = !['done', 'cancelled'].includes(t.state);
          return action === 'list'
            ? args.includes('--all') || open
            : t.unread || (open && t.assignee === actor);
        })
        .map((t) => ({
          id: t.key,
          from: t.sender,
          to: t.assignee,
          status: t.status,
          priority: t.priority,
          waiting: t.waiting,
          title: t.title,
          unread: t.unread,
          last: (t.lastUnread || t.history.at(-1)).note.slice(0, 220),
        }));
    }
    if (action === 'create') {
      const [to, type, priority, title, detail, ...deps] = args;
      const assignee =
        to?.toLowerCase() === 'owner'
          ? 'Owner'
          : p.roles.find((r) => [r.id, r.actor].some((s) => s.toLowerCase() === to?.toLowerCase()))?.actor;
      return q.execute(actor, { action, assignee, kind: match(type, kinds), priority, title, detail, deps });
    }
    if (action === 'quota') return q.execute(actor, { action, note: args.join(' ') });
    if (!r.writer && ['implement', 'submit', 'link'].includes(action))
      throw Error('Read-only role. Return findings to the writer.');
    if (['pass', 'link'].includes(action)) {
      const [ref, ...evidence] = rest;
      const sha = await resolveEvidence(p, r, ref, action === 'pass');
      return q.execute(actor, { action, id, sha, note: evidence.join(' ') });
    }
    return q.execute(actor, { action, id, note: rest.join(' ') });
  } finally {
    q.close();
  }
}
try {
  const result = await run();
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
