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
export function plan(items, snapshot) {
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
            ? [integrated.has(ref) ? 'Integrated' : 'Outside main']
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
  const main = agents.find((a) => a.name === 'Codex');
  const hash = main?.gameHash;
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
        a.behind + ' commits behind main. Read current main before working. Sync requires approval.',
      );
    for (const t of refs) hints.push(t.key + ' · ' + t.title + ' · ' + t.status);
    for (const t of mine) {
      if (t.waiting.length) hints.push(t.key + ' needs ' + t.waiting.join(', '));
      if (t.released.length)
        hints.push(t.key + ' · ' + t.released.join(', ') + ' finished. Check whether to resume.');
    }
    const suggestions = {
      Claude: [
        [
          'Profile district transitions',
          'Measure memory and frame times at district boundaries. Reuse existing streaming tests and report the worst transition before proposing any change.',
        ],
        [
          'Check the new tram at both stops',
          'Compare stopping positions and door clearance at Luma and Sickla kaj. Report a reproducible mismatch or the checked views.',
        ],
      ],
      Gemini: [
        [
          'Audit the ridge and café references',
          'Compare the latest ridge and café changes with dated public references. Record only new, actionable discrepancies and confidence.',
        ],
        [
          'Audit the ferry and north shore',
          'Compare the latest ferry and north shore geometry with existing sources. Flag remaining drift for Claude without repeating completed research.',
        ],
      ],
      Codex: [
        [
          'Review remaining integration findings',
          'Recheck the open findings in TASKS.md against the current main version. Separate resolved issues from reproducible defects.',
        ],
        [
          'Compare performance across milestones',
          'Use existing QA tooling to compare the latest reviewed game with its predecessor. Report regressions and reproduction steps.',
        ],
      ],
    };
    const drafts = (suggestions[a.name] || [])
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
          title: main.gameTitle,
          review: coverage?.key,
          status: coverage?.state === 'done' ? 'Verified' : coverage?.status || 'Unreviewed',
        }
      : null,
  };
}
