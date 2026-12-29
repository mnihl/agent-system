const open = (t) => !['done', 'cancelled'].includes(t.state);
const same = (s) => s?.trim().toLowerCase();
export function classify(t, agents, items) {
  if (t.archived) return 'Archived';
  if (t.state === 'approval') return 'Awaiting your review';
  if (t.assignee !== 'Owner') return 'Agent updates';
  if (t.kind === 'Decision' || items.some((i) => open(i) && i.waiting.includes(t.key)))
    return 'Decisions and blockers';
  const a = agents.find((a) => a.name === t.sender);
  if (
    t.history[0].action === 'reported' &&
    a?.fields &&
    !a.draft &&
    !t.history.some((e) => e.action === 'reply')
  ) {
    const field = t.kind === 'Photo' ? 'Photo' : 'Owner';
    if (
      same(a.fields[field]) !== same(t.detail) ||
      (a.stale && /approv\w* (?:a |the )?commit/i.test(t.detail))
    )
      return 'Possibly outdated';
  }
  if (t.kind === 'Photo') return /optional/i.test(t.detail) ? 'Optional photos' : 'Photo requests';
  if (t.kind === 'Idea') return 'Ideas';
  return 'Feedback';
}
export function plan(items, snapshot, project) {
  const agents = snapshot.agents || [];
  const byKey = new Map(items.map((t) => [t.key, t]));
  const reviews = new Map(items.filter((t) => t.review).map((t) => [t.review, t]));
  const integrated = new Set(snapshot.integrated);
  const rows = items.map((t) => {
    const ref = t.commit || t.review;
    const review = reviews.get(ref);
    const stage =
      t.state === 'approval'
        ? 'Awaiting approval'
        : t.state === 'implemented'
          ? 'Implemented'
          : t.commit
            ? 'Committed'
            : t.review
              ? 'Independent QA'
              : '';
    const evidence = ref
      ? [
          stage,
          ref.slice(0, 8),
          ...(snapshot.main && !snapshot.offline
            ? [integrated.has(ref) ? 'Integrated' : 'Outside ' + project.branch]
            : ['Git unknown']),
          ...(review
            ? [
                review.state === 'done'
                  ? 'Verified'
                  : review.state === 'blocked'
                    ? 'QA blocked'
                    : review.state === 'cancelled'
                      ? 'QA cancelled'
                      : 'QA pending',
              ]
            : []),
        ].join(' · ')
      : stage;
    const group = classify(t, agents, items);
    const released =
      t.state === 'blocked'
        ? [...new Set(t.history.findLast((e) => e.action === 'block')?.note.match(/Q-\d+/g))].filter(
            (k) => byKey.get(k)?.state === 'done',
          )
        : [];
    return { ...t, group, evidence, released };
  });
  const main = agents.find((a) => a.branch === project.branch);
  const hash = main?.buildHash;
  const coverage = reviews.get(hash);
  const backlog = agents.map((a) => {
    const mine = rows.filter((t) => t.assignee === a.name && open(t));
    const ordered = ['active', 'ready'].flatMap((state) => mine.filter((t) => t.status === state));
    const next = ordered[0];
    const refs = [...new Set(a.fields?.['Next action']?.match(/Q-\d+/g))]
      .map((k) => byKey.get(k))
      .filter(Boolean);
    const hints = [];
    if (a.behind)
      hints.push(
        a.behind +
          ' commits behind ' +
          project.branch +
          '. Read the current branch before working. Sync requires approval.',
      );
    for (const t of refs) hints.push(t.key + ' · ' + t.title + ' · ' + t.status);
    for (const t of mine) {
      if (t.waiting.length) hints.push(t.key + ' needs ' + t.waiting.join(', '));
      if (t.released.length)
        hints.push(t.key + ' · ' + t.released.join(', ') + ' finished. Check whether to resume.');
    }
    const role = project.roles.find((r) => r.actor === a.name);
    const drafts = (project.drafts || [])
      .filter(([id]) => id === role?.id)
      .map(([, title, detail]) => [title, detail])
      .filter(([title]) => !items.some((t) => t.title === title && t.assignee === a.name))
      .slice(0, Math.max(0, 2 - ordered.length))
      .map(([title, detail]) => ({ assignee: a.name, title, detail }));
    return { name: a.name, next: next?.key, ready: ordered.map((t) => t.key), hints, drafts };
  });
  return {
    items: rows,
    backlog,
    build: hash
      ? {
          hash,
          title: main.buildTitle,
          review: coverage?.key,
          status: coverage?.state === 'done' ? 'Verified' : coverage?.status || 'Unreviewed',
        }
      : null,
  };
}
