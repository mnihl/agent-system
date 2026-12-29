import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inspect } from '../status.mjs';
import { plan, classify } from '../planning.mjs';
import { prompt } from './registry.mjs';
const exec = promisify(execFile);
const open = (t) => !['done', 'cancelled'].includes(t.state);
async function git(folder, ...args) {
  return (
    await exec('git', ['--no-optional-locks', ...args], { cwd: folder, timeout: 14000, windowsHide: true })
  ).stdout.trim();
}
export async function resolveEvidence(p, r, hash, review) {
  if (!/^[a-f0-9]{7,40}$/i.test(hash || '')) throw Error('Use an unambiguous commit hash.');
  const sha = await git(p.folder, 'rev-parse', '--verify', hash + '^{commit}');
  if (!review) await git(p.folder, 'merge-base', '--is-ancestor', sha, r.branch);
  return sha;
}
export async function repository(p, q) {
  // Generic projects need counts, not personal filenames or note contents.
  const head = await git(p.folder, 'rev-parse', p.branch);
  const history = q.items().some((t) => t.commit)
    ? new Set((await git(p.folder, 'rev-list', head)).split(/\r?\n/))
    : new Set();
  const workspaces = new Map();
  for (const role of p.roles) {
    if (!workspaces.has(role.folder)) {
      const branch = await git(role.folder, 'branch', '--show-current');
      const revision = await git(role.folder, 'rev-parse', 'HEAD');
      const changes = await git(role.folder, 'status', '--porcelain');
      workspaces.set(role.folder, {
        branch,
        head: revision,
        edits: changes ? changes.split(/\r?\n/).length : 0,
      });
    }
  }
  const agents = p.roles.map((r) => ({
    name: r.actor,
    ...workspaces.get(r.folder),
    mismatch: workspaces.get(r.folder).branch !== r.branch,
  }));
  return {
    main: head,
    agents,
    checked: Date.now(),
    integrated: q
      .items()
      .map((t) => t.commit)
      .filter((h) => history.has(h)),
  };
}
// On first connection capture pre-existing, unqueued suggestions without replaying them.
// Only inspect newly linked historical commits once per process.
export function watchMonitor(p, q, source = inspect) {
  const file = p.baseline;
  let baseline = existsSync(file) ? new Set(JSON.parse(readFileSync(file, 'utf8'))) : null;
  const scanned = new Set(),
    pending = new Map();
  const apply = (kind, args) => (kind === 'qa' ? q.ensureReview(...args) : q.importNote(...args));
  async function sync() {
    const suggestions = new Map();
    const capture = (kind, args) => suggestions.set(args[0], { kind, args });
    const items = q.items();
    const snapshot = await source(
      {
        items: () => items,
        ensureReview: (...args) => capture('qa', args),
        importNote: (...args) => capture('note', args),
      },
      true,
      scanned,
      p,
    );
    if (snapshot.agents.some((a) => a.missing) && !baseline)
      throw Error('Waiting for all project handoffs to establish the migration baseline.');
    if (!baseline) {
      writeFileSync(file, JSON.stringify([...suggestions.keys()]), { flag: 'wx' });
      baseline = new Set(suggestions.keys());
    }
    for (const [key, candidate] of suggestions) {
      const { kind, args } = candidate;
      if (!baseline.has(key)) apply(kind, args);
      else if (
        kind === 'qa'
          ? !items.some((t) => t.review === key)
          : !items.some((t) => t.sender === args[1] && t.detail === args[4])
      )
        pending.set(key, candidate);
    }
    for (const t of items) if (t.commit) scanned.add(t.commit);
    for (const [key, { kind, args }] of pending) {
      if (
        kind === 'qa'
          ? items.some((t) => t.review === key)
          : !suggestions.has(key) || items.some((t) => t.sender === args[1] && t.detail === args[4])
      )
        pending.delete(key);
    }
    return snapshot;
  }
  return {
    sync,
    suggestions: () =>
      [...pending].map(([key, { kind, args }]) => ({
        key,
        kind,
        title: kind === 'qa' ? key.slice(0, 8) + ' · ' + args[1] : args[3],
        detail: kind === 'qa' ? 'Queue an independent check for this exact revision.' : args[4],
      })),
    accept(key) {
      const e = pending.get(key);
      if (!e) throw Error('Suggestion is no longer available.');
      const id = apply(e.kind, e.args);
      pending.delete(key);
      return id || 'Imported';
    },
  };
}
export async function peek(p, q) {
  if (!p.watch) return repository(p, q);
  // No event generation from brief or while the legacy monitor is already running.
  return inspect(q, false, new Set(), p);
}
export function board(p, q, snapshot = {}, actor = 'Owner') {
  const rows = q.items(actor);
  if (p.watch) return plan(rows, snapshot, p);
  const items = rows.map((t) => ({
    ...t,
    group: classify(t, [], rows),
    evidence: t.commit
      ? 'Linked ' +
        t.commit.slice(0, 8) +
        (snapshot.offline
          ? ' · Git unknown'
          : snapshot.integrated?.includes(t.commit)
            ? ' · Integrated'
            : ' · Outside ' + p.branch)
      : '',
  }));
  const backlog = p.roles.map((r) => {
    const mine = items.filter((t) => open(t) && t.assignee === r.actor);
    const ready = ['active', 'ready'].flatMap((s) => mine.filter((t) => t.status === s).map((t) => t.key));
    const drafts = (p.drafts || [])
      .filter(([id, title]) => id === r.id && !items.some((t) => t.title === title && t.assignee === r.actor))
      .slice(0, Math.max(0, 2 - ready.length))
      .map(([, title, detail]) => ({ assignee: r.actor, title, detail }));
    return {
      name: r.actor,
      next: ready[0],
      ready,
      drafts,
      hints: mine.filter((t) => t.waiting.length).map((t) => t.key + ' needs ' + t.waiting.join(', ')),
    };
  });
  return { items, backlog };
}
export function summary(p, q, snapshot, monitor) {
  const { items, backlog, build } = board(p, q, snapshot);
  const reports = q.reports();
  const roles = p.roles.map((r) => {
    const git = snapshot.agents?.find((a) => a.name === r.actor);
    const quota = reports.find((i) => i.kind === 'quota' && i.actor === r.actor);
    const progress = reports.find((i) => i.kind === 'progress' && i.actor === r.actor);
    return {
      ...r,
      prompt: prompt(p, r),
      quota,
      progress,
      git: git && {
        branch: git.branch,
        missing: git.missing,
        behind: git.behind,
        pending: git.pending,
        head: git.head,
        edits: git.edits,
        stale: git.stale,
        mismatch: git.mismatch,
      },
      ...backlog.find((b) => b.name === r.actor),
    };
  });
  const recent = items
    .flatMap((t) => t.history.map((e) => ({ id: t.id, key: t.key, title: t.title, ...e })))
    .sort((a, b) => b.seq - a.seq)
    .slice(0, 80);
  const compact = items.map(({ history, lastUnread, detail, ...t }) => {
    const last = lastUnread || history.at(-1);
    return { ...t, result: undefined, seq: history.at(-1).seq, note: (last.note || detail).slice(0, 230) };
  });
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    branch: p.branch,
    release: p.release,
    roles,
    items: compact,
    recent,
    build,
    checked: snapshot.checked,
    offline: !!snapshot.offline,
    head: snapshot.main,
    legacy: !!p.legacy,
    suggestions: monitor?.suggestions() || [],
  };
}
