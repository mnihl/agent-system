import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const kinds = ['Task', 'Request', 'Decision', 'Photo', 'Feedback', 'Idea'];
const ownerKinds = kinds.slice(2);
const terminal = ['done', 'cancelled'];
const key = (n) => 'Q-' + String(n).padStart(3, '0');
const check = (v, msg) => {
  if (!v) throw new Error(msg);
};
function clean(value, max = 2000) {
  check(
    typeof value === 'string' &&
      value.trim() &&
      value.length <= max &&
      !/[\x00-\x08\x0b-\x1f\x7f]/.test(value),
    'Enter 1–' + max + ' characters of plain text.',
  );
  return value.trim();
}
export function identify(value) {
  const match = /^(?:Q-)?(\d+)$/i.exec(String(value));
  check(match && Number.isSafeInteger(+match[1]) && +match[1] > 0, 'Use an ID such as Q-001.');
  return +match[1];
}
export function createQueue(
  dir,
  { actors, filename = 'queue.sqlite', reviewer, reviewLabel = 'Verify changes' },
) {
  const roles = [...actors, 'Owner'];
  check(
    actors.length && new Set(roles).size === roles.length && !actors.includes('Plan'),
    'Invalid queue actors.',
  );
  check(/^[a-z0-9-]+\.sqlite$/.test(filename), 'Invalid database filename.');
  if (dir !== ':memory:') mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dir === ':memory:' ? dir : join(dir, filename));
  db.exec(`PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS items(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, sender TEXT, assignee TEXT, title TEXT,
      detail TEXT, priority INTEGER, state TEXT, result TEXT DEFAULT '', created TEXT, updated TEXT, version INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS links(item INTEGER REFERENCES items(id), dep INTEGER REFERENCES items(id), PRIMARY KEY(item,dep));
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, item INTEGER REFERENCES items(id), actor TEXT, action TEXT, note TEXT, created TEXT);
    CREATE TABLE IF NOT EXISTS reads(actor TEXT, item INTEGER, seq INTEGER, PRIMARY KEY(actor,item));
    CREATE TABLE IF NOT EXISTS reports(actor TEXT, kind TEXT, note TEXT, created TEXT, PRIMARY KEY(actor,kind));
    CREATE TABLE IF NOT EXISTS deliveries(item INTEGER PRIMARY KEY REFERENCES items(id), sha TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reviews(sha TEXT PRIMARY KEY, item INTEGER UNIQUE REFERENCES items(id));
    CREATE TABLE IF NOT EXISTS archived(item INTEGER PRIMARY KEY REFERENCES items(id));
    CREATE TABLE IF NOT EXISTS imports(source TEXT PRIMARY KEY, item INTEGER REFERENCES items(id));`);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function transaction(fn, write = true) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  // Dependencies must already exist when a task is created. This makes cycles impossible.
  function list(actor) {
    const tasks = query('SELECT * FROM items ORDER BY priority,id');
    const map = new Map(tasks.map((t) => [t.id, t]));
    for (const { item, sha } of query('SELECT * FROM reviews')) map.get(item).review = sha;
    for (const { item, sha } of query('SELECT * FROM deliveries')) map.get(item).commit = sha;
    for (const { item } of query('SELECT * FROM archived')) map.get(item).archived = true;
    for (const t of tasks)
      Object.assign(t, { key: key(t.id), deps: [], waiting: [], history: [], unread: false });
    for (const { item, dep } of query('SELECT * FROM links')) {
      map.get(item).deps.push(key(dep));
      if (map.get(dep).state !== 'done') map.get(item).waiting.push(key(dep));
    }
    const seen = new Map(query('SELECT * FROM reads WHERE actor=?', actor).map((r) => [r.item, r.seq]));
    for (const e of query('SELECT * FROM events ORDER BY seq')) {
      const t = map.get(e.item);
      t.history.push(e);
      const routine =
        e.action === 'progress' || (actor === 'Owner' && ['claim', 'resume'].includes(e.action));
      if (
        !routine &&
        e.actor !== actor &&
        ([t.sender, t.assignee].includes(actor) ||
          (actor === 'Owner' && t.sender === 'Plan' && e.actor !== 'Plan')) &&
        e.seq > (seen.get(e.item) || 0)
      ) {
        t.unread = true;
        t.lastUnread = e;
      }
    }
    for (const t of tasks) t.status = t.state === 'open' ? (t.waiting.length ? 'waiting' : 'ready') : t.state;
    return tasks;
  }
  function record(id, actor, action, note, now) {
    const seq = run(
      'INSERT INTO events(item,actor,action,note,created) VALUES(?,?,?,?,?)',
      id,
      actor,
      action,
      note,
      now,
    ).lastInsertRowid;
    // A background checkpoint must not acknowledge an incoming message on the agent's behalf.
    if (action !== 'progress') run('INSERT OR REPLACE INTO reads VALUES(?,?,?)', actor, id, seq);
  }
  function execute(actor, cmd) {
    check(roles.includes(actor) || (actor === 'Plan' && cmd.action === 'create'), 'Unknown role.');
    return transaction(() => {
      const now = new Date().toISOString();
      const { action } = cmd;
      if (action === 'quota' || (action === 'progress' && cmd.id === '-')) {
        check(actor !== 'Owner', 'Only agents can post reports.');
        if (action === 'progress') {
          check(
            !one("SELECT id FROM items WHERE assignee=? AND state='active'", actor),
            'Post progress on your active task by ID.',
          );
        }
        run('INSERT OR REPLACE INTO reports VALUES(?,?,?,?)', actor, action, clean(cmd.note, 500), now);
        return actor;
      }
      if (action === 'create') {
        const { assignee, kind } = cmd;
        check(roles.includes(assignee) && kinds.includes(kind), 'Invalid recipient or type.');
        check(
          ownerKinds.includes(kind) === (assignee === 'Owner'),
          'Send decisions, photos, feedback or ideas to Owner. Send tasks and requests to an agent.',
        );
        const title = clean(cmd.title, 160),
          detail = clean(cmd.detail),
          priority = Number(cmd.priority ?? 2);
        check([1, 2, 3].includes(priority), 'Priority must be 1, 2 or 3.');
        const mentioned =
          assignee === 'Owner'
            ? []
            : [...detail.matchAll(/(?:^|\n)Depends on (Q-\d+)\b/gi)].map((m) => identify(m[1]));
        const deps = [...new Set([...(cmd.deps || []).map(identify), ...mentioned])];
        for (const dep of deps)
          check(
            one(
              'SELECT id FROM items WHERE id=? AND state!=? AND id NOT IN (SELECT item FROM archived)',
              dep,
              'cancelled',
            ),
            'Unknown, archived or cancelled dependency ' + key(dep),
          );
        check(
          !one(
            "SELECT id FROM items WHERE assignee=? AND lower(title)=lower(?) AND state NOT IN ('done','cancelled')",
            assignee,
            title,
          ),
          'An open item already has this title for that recipient.',
        );
        const id = run(
          "INSERT INTO items(kind,sender,assignee,title,detail,priority,state,created,updated) VALUES(?,?,?,?,?,?,'open',?,?)",
          kind,
          actor,
          assignee,
          title,
          detail,
          priority,
          now,
          now,
        ).lastInsertRowid;
        for (const dep of deps) run('INSERT INTO links VALUES(?,?)', id, dep);
        record(id, actor, 'created', detail, now);
        return key(id);
      }
      const tasks = list(actor);
      if (action === 'next' || action === 'claim-next') {
        const own = tasks.filter((t) => t.assignee === actor);
        const t = own.find((t) => t.status === 'active') || own.find((t) => t.status === 'ready');
        if (!t || action === 'next') return t || null;
        check(
          t.status !== 'active',
          'There is already an active item for this role. Use next and check the previous session before resuming.',
        );
        return change(t, 'claim', '', actor, now);
      }
      const t = tasks.find((t) => t.id === identify(cmd.id));
      check(t, 'Unknown queue ID.');
      if (cmd.version !== undefined)
        check(t.version === Number(cmd.version), 'This item changed. Refresh and read it again.');
      if (action === 'read') {
        run('INSERT OR REPLACE INTO reads VALUES(?,?,?)', actor, t.id, t.history.at(-1).seq);
        return t.key;
      }
      return change(t, action, cmd.note, actor, now, cmd.sha);
    });
  }
  function change(t, action, note, actor, now, sha) {
    const own = t.assignee === actor,
      owner = actor === 'Owner';
    let state = t.state,
      result = t.result,
      priority = t.priority;
    if (action !== 'reply') check(!terminal.includes(t.state), 'This item is closed.');
    switch (action) {
      case 'archive':
      case 'restore':
        check(
          owner && own && t.history[0].action === 'reported',
          'Only imported owner notes can be archived.',
        );
        check(
          action === 'restore' ||
            !one(
              "SELECT id FROM links JOIN items ON item=id WHERE dep=? AND state NOT IN ('done','cancelled')",
              t.id,
            ),
          'An open task needs this answer.',
        );
        if (action === 'archive') run('INSERT OR IGNORE INTO archived VALUES(?)', t.id);
        else run('DELETE FROM archived WHERE item=?', t.id);
        note = action === 'archive' ? 'Filed without a decision' : 'Returned to the inbox';
        break;
      case 'implement':
      case 'submit':
        check(
          own && !owner && !t.review && t.state === (action === 'implement' ? 'active' : 'implemented'),
          'Claim, implement and submit your own work in order.',
        );
        state = action === 'implement' ? 'implemented' : 'approval';
        note = clean(note);
        break;
      case 'revise':
        check(
          (own || owner) && ['implemented', 'approval'].includes(state),
          'Only pending work can return for revisions.',
        );
        state = 'open';
        note = clean(note);
        break;
      case 'link':
      case 'pass':
        check(own && !owner && /^[0-9a-f]{40}$/.test(sha), 'A verified full commit ID is required.');
        if (action === 'pass') {
          check(
            t.review === sha && state === 'active',
            'Claim the matching review and check the exact requested commit.',
          );
        } else {
          check(!t.review && state === 'approval', 'Only submitted work can be linked.');
          run('INSERT INTO deliveries VALUES(?,?)', t.id, sha);
        }
        state = 'done';
        result = note = clean(note);
        break;
      case 'progress':
        check(
          own && !owner && t.status === 'active',
          'Only the assignee can report progress on active work.',
        );
        // Keep actionable state, read receipts and pending owner edits intact.
        record(t.id, actor, action, clean(note, 500), now);
        run('UPDATE items SET updated=? WHERE id=?', now, t.id);
        return t.key;
      case 'claim':
        check(own && t.status === 'ready', 'Only the assigned agent can claim a ready item.');
        check(
          !one("SELECT id FROM items WHERE assignee=? AND state='active'", actor),
          'Finish or block your current task first.',
        );
        state = 'active';
        run("DELETE FROM reports WHERE actor=? AND kind='progress'", actor);
        note = '';
        break;
      case 'block':
        check(
          own && ['active', 'ready'].includes(t.status),
          'Only the assignee can block a ready or active task.',
        );
        state = 'blocked';
        note = clean(note);
        break;
      case 'resume':
        check((own || owner) && state === 'blocked', 'Only a blocked item can return to the queue.');
        state = 'open';
        note = note ? clean(note) : 'Returned to queue';
        break;
      case 'done':
        check(!t.review, 'Use pass with the exact tested commit and evidence, or block on findings.');
        check(
          own && ['active', 'ready'].includes(t.status),
          'Only the assignee can finish a ready or active task.',
        );
        state = 'done';
        result = note = clean(note);
        break;
      case 'priority':
        check(owner && [1, 2, 3].includes(Number(note)), 'Owner priority must be 1, 2 or 3.');
        priority = Number(note);
        note = String(priority);
        break;
      case 'cancel':
        check(owner || actor === t.sender, 'Only the owner or requester can cancel.');
        check(
          !one(
            "SELECT id FROM links JOIN items ON item=id WHERE dep=? AND state NOT IN ('done','cancelled')",
            t.id,
          ),
          'Cancel downstream tasks first or finish this prerequisite.',
        );
        state = 'cancelled';
        note = clean(note);
        break;
      case 'reply':
        note = clean(note);
        break;
      default:
        throw Error('Unknown action.');
    }
    if (action !== 'archive') run('DELETE FROM archived WHERE item=?', t.id);
    run(
      'UPDATE items SET state=?,result=?,priority=?,updated=?,version=version+1 WHERE id=?',
      state,
      result,
      priority,
      now,
      t.id,
    );
    record(t.id, actor, action, note, now);
    return action === 'claim' ? list(actor).find((row) => row.id === t.id) : t.key;
  }
  // A review is an independent check, never permission to commit, merge or publish.
  function ensureReview(sha, subject) {
    check(/^[0-9a-f]{40}$/.test(sha), 'Invalid review target.');
    return transaction(() => {
      const prior = one('SELECT item FROM reviews WHERE sha=?', sha);
      if (prior) return key(prior.item);
      const now = new Date().toISOString();
      check(actors.includes(reviewer), 'No reviewer assigned.');
      const title = reviewLabel + ' · ' + sha.slice(0, 8);
      const detail =
        subject.slice(0, 300) +
        '\nReview ' +
        sha +
        ' independently. Inspect the diff, run relevant checks and report evidence and gaps. Block on defects. No commit, merge or deployment authority.';
      const id = run(
        "INSERT INTO items(kind,sender,assignee,title,detail,priority,state,created,updated) VALUES('Task','Plan',?,?,?,1,'open',?,?)",
        reviewer,
        title,
        detail,
        now,
        now,
      ).lastInsertRowid;
      run('INSERT INTO reviews VALUES(?,?)', sha, id);
      record(id, 'Plan', 'created', detail, now);
      return key(id);
    });
  }
  // Only surface a given legacy handoff request once, even across dashboard restarts.
  function importNote(source, actor, kind, title, detail) {
    return transaction(() => {
      if (one('SELECT item FROM imports WHERE source=?', source)) return;
      const now = new Date().toISOString();
      const id = run(
        "INSERT INTO items(kind,sender,assignee,title,detail,priority,state,created,updated) VALUES(?,?,'Owner',?,?,2,'open',?,?)",
        kind,
        actor,
        clean(title, 160),
        clean(detail),
        now,
        now,
      ).lastInsertRowid;
      record(id, actor, 'reported', detail, now);
      run('INSERT INTO imports VALUES(?,?)', source, id);
    });
  }
  return {
    execute,
    ensureReview,
    importNote,
    reports: () => query('SELECT * FROM reports ORDER BY actor,kind'),
    items: (actor = 'Owner') => transaction(() => list(actor), false),
    close: () => db.close(),
  };
}
