const $ = (s) => document.querySelector(s);
const el = (tag, cls = '', text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};
const btn = (text, on, cls = '') => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = on;
  return b;
};
const when = (time) =>
  new Date(time).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const open = (t) => !['done', 'cancelled'].includes(t.state);
const priority = ['', 'High', 'Normal', 'Low'];
const pill = (v, c = v) => el('span', 'pill ' + c, v);
const modal = $('#modal'),
  body = $('#body');
let tab = 'inbox',
  data = { items: [], agents: [] },
  latest = 0,
  signature = '';
function dialog(title) {
  $('#error').textContent = '';
  $('#heading').textContent = title;
  body.replaceChildren();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
$('.close').onclick = () => modal.close();
async function refresh(force = false) {
  const n = ++latest;
  try {
    const r = await fetch('/api', { cache: 'no-store' });
    if (!r.ok) throw Error();
    const d = await r.json();
    if (n !== latest) return;
    data = d;
    const sig = JSON.stringify([d.items, d.agents, d.reports, d.offline, d.build, d.main]);
    if (sig !== signature || force) {
      render();
      signature = sig;
    }
    $('#fresh').textContent = d.offline
      ? 'Worktrees unavailable · queue online'
      : d.checked
        ? 'Git reports checked ' + when(d.checked) + ' · queue refreshes every 10 seconds'
        : 'Reading Git reports…';
  } catch {
    $('#fresh').textContent = 'Offline · showing last known data';
  }
}
async function post(cmd) {
  try {
    const r = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Queue-Token': data.token },
      body: JSON.stringify(cmd),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    modal.close();
    if (cmd.action === 'create') {
      tab = 'queue';
      $('#who').value = '';
    }
    await refresh(true);
  } catch (e) {
    $('#error').textContent = e.message + ' Close and reopen this item to see its current state.';
  }
}
function context(t) {
  if (t.history[0].action !== 'reported') return '';
  if (/^Start Gemini\b/i.test(t.detail) && data.agents.some((a) => a.name === 'Gemini' && a.fields?.Task))
    return 'Gemini already has an assignment. Check its report before starting another session.';
  return 'Imported from a Git handoff. Check the latest report before acting.';
}
function show(t) {
  dialog(t.key + ' · ' + t.title);
  const action = (a, note) => post({ action: a, id: t.id, version: t.version, note });
  body.append(
    el(
      'div',
      'sub',
      t.sender +
        ' → ' +
        t.assignee +
        ' · ' +
        t.kind +
        ' · ' +
        t.status +
        ' · ' +
        priority[t.priority] +
        ' priority',
    ),
  );
  if (context(t)) body.append(el('div', 'alert', context(t)));
  if (t.evidence) body.append(el('strong', '', t.evidence));
  if (t.state === 'approval')
    body.append(
      el(
        'p',
        'alert',
        'Review the diff in the agent chat. Each commit needs explicit approval there. Merges require separate approval. Only you push.',
      ),
    );
  if (t.group === 'Possibly outdated')
    body.append(
      el(
        'p',
        'sub',
        'A newer handoff or clean checkout may supersede this request. Archiving leaves it unanswered.',
      ),
    );
  if (t.deps.length) {
    const row = el('div', 'row');
    row.append(el('small', '', 'Depends on'));
    for (const id of t.deps)
      row.append(
        btn(id + (t.waiting.includes(id) ? ' · waiting' : ' · done'), () =>
          show(data.items.find((i) => i.key === id)),
        ),
      );
    body.append(row);
  }
  for (const event of t.history) {
    const line = el('div', 'history');
    line.append(
      el('small', '', event.actor + ' · ' + event.action + ' · ' + when(event.created)),
      document.createTextNode(event.note),
    );
    body.append(line);
  }
  if (open(t)) {
    const row = el('div', 'row');
    row.append(el('small', '', 'Set priority'));
    for (const p of [1, 2, 3]) {
      const b = btn(priority[p], () => action('priority', p));
      b.disabled = t.priority === p;
      row.append(b);
    }
    body.append(row);
  }
  const input = el('textarea');
  input.rows = 3;
  input.maxLength = 2000;
  input.placeholder = 'Write an answer, instruction or reason…';
  input.setAttribute('aria-label', 'Response');
  const row = el('div', 'row');
  if (t.assignee === 'Owner' && t.status === 'ready')
    row.append(btn('Answer & close', () => action('done', input.value), 'primary'));
  row.append(btn('Reply', () => action('reply', input.value)));
  if (open(t) && t.history[0].action === 'reported')
    row.append(
      btn(t.archived ? 'Restore' : 'Archive without answering', () =>
        action(t.archived ? 'restore' : 'archive'),
      ),
    );
  if (['implemented', 'approval'].includes(t.state))
    row.append(btn('Request changes', () => action('revise', input.value)));
  if (t.status === 'blocked') row.append(btn('Return to queue', () => action('resume', input.value)));
  if (open(t))
    row.append(
      btn('Cancel with reason', () => {
        if (input.value.trim() && confirm('Cancel ' + t.key + '?')) action('cancel', input.value);
        else if (!input.value.trim()) $('#error').textContent = 'Enter a reason to cancel.';
      }),
    );
  if (t.unread) row.append(btn('Mark read', () => action('read')));
  body.append(
    input,
    row,
    el('small', '', 'Replies are saved in the queue. An idle session must be resumed to read them.'),
  );
}
function form(draft) {
  dialog('Assign work');
  body.append($('#create').content.cloneNode(true));
  const form = $('#ticket');
  if (draft?.assignee)
    for (const key of ['title', 'detail', 'assignee']) form.elements[key].value = draft[key];
  for (const t of data.items.filter(open)) {
    const l = el('label', 'inline'),
      c = el('input');
    c.type = 'checkbox';
    c.name = 'deps';
    c.value = t.id;
    l.append(c, document.createTextNode(t.key + ' · ' + t.title));
    $('#dependencies').append(l);
  }
  if (!$('#dependencies label')) $('#dependencies').hidden = true;
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    post({ ...Object.fromEntries(f), action: 'create', deps: f.getAll('deps') });
  };
}
$('#new').onclick = form;
function setup() {
  dialog('Connect each agent · v0.4');
  body.append(
    el(
      'p',
      '',
      'Open a fresh session in the same folder after the previous writer stops. Paste the matching prompt once. No branch sync required.',
    ),
  );
  for (const role of ['Claude', 'Gemini', 'Codex']) {
    const folder = { Claude: 'stlm-worktrees/claude', Gemini: 'stlm-worktrees/gemini', Codex: 'stlm' }[role];
    const target = data.build?.review && data.build?.hash
      ? 'At dashboard refresh the current game target was ' + data.build.review + ' at ' + data.build.hash + '. '
      : '';
    const focus = {
      Claude:
        'Lead implementation on build/walk. Compare recent game commits with the handoff, check the latest transit and district work for regressions and continue approved work. Use localhost and local references. Coordinate findings with Codex and Gemini.',
      Gemini:
        'Stay on research/route. Read the latest main files through Git without syncing. Reconcile old merge notices with actual Git history. Check the newest subway stops and districts against dated public references. Send Claude only new, actionable findings.',
      Codex:
        target + 'Stay on main. Recheck brief and prioritise the latest game QA ticket. Verify its exact hash independently, including subway travel, new districts and changed controls where relevant. Report evidence and gaps. Block on defects. Never pass older tickets using a newer build. Give the owner the full tested hash and release recommendation.',
    }[role];
    const prompt = `Use v0.4 as ${role} in $HOME/${folder}. Read $HOME/agent-system/AGENTS.md, $HOME/stlm/AGENTS.md and $HOME/stlm/docs/resume.md from disk. Check your handoff, Git status and diffs. Preserve local edits. In PowerShell run node "$HOME/agent-system/agent.mjs" ${role} brief and repeat with inbox. Respect current owner priorities. Check evidence before claiming in-scope work.

${focus}

Use the queue for updates. Leave changes uncommitted. Ask for explicit approval per commit and separate approval per merge or sync. Never credit agents in commits. Main is for integration. Until the owner confirms Cloudflare uses release, any stlm main push can publish the game. Only the owner promotes a tested commit to release. Never push, deploy, update release or change Cloudflare settings.`;
    const row = el('div', 'row');
    row.append(
      el('strong', '', role),
      btn('Copy prompt', async (e) => {
        const b = e.currentTarget;
        try {
          await navigator.clipboard.writeText(prompt);
          b.textContent = 'Copied';
        } catch {
          b.textContent = 'Select the text below';
        }
      }),
    );
    body.append(row, el('pre', '', prompt));
  }
  body.append(
    el(
      'small',
      '',
      'The dashboard does not start sessions or spend API credits. If access is blocked, report it and use a consolidated Git handoff.',
    ),
  );
}
$('#guide').onclick = setup;
// Prefer current queue work over the last recovery handoff. Keep the Git evidence available in detail.
function latestReport(a, tasks) {
  const active = tasks.find((t) => t.status === 'active');
  if (active) {
    const event = active.history.findLast((e) => ['claim', 'progress'].includes(e.action));
    return {
      state: 'In progress',
      time: event.created,
      title: active.key + ' · ' + active.title,
      note: event.note || 'Claimed. Waiting for the first progress update.',
    };
  }
  const standalone = data.reports?.find((r) => r.actor === a.name && r.kind === 'progress');
  const recent = tasks
    .map((t) => ({
      t,
      event: t.history.findLast(
        (e) =>
          e.actor === a.name && ['done', 'block', 'implement', 'submit', 'link', 'pass'].includes(e.action),
      ),
    }))
    .filter(({ t, event }) => event && ['done', 'blocked', 'implemented', 'approval'].includes(t.status))
    .sort((x, y) => y.event.seq - x.event.seq)[0];
  const cutoff = a.time || 0;
  if (
    standalone &&
    Date.parse(standalone.created) > cutoff &&
    (!recent || standalone.created >= recent.event.created)
  )
    return { state: 'Update', time: standalone.created, title: 'Current assignment', note: standalone.note };
  if (recent && Date.parse(recent.event.created) > cutoff)
    return {
      state:
        {
          block: 'Blocked',
          implement: 'Implemented',
          submit: 'Awaiting approval',
          link: 'Committed',
          pass: 'Verified',
        }[recent.event.action] || 'Reported done',
      task: recent.t,
      time: recent.event.created,
      title: recent.t.key + ' · ' + recent.t.title,
      note: recent.event.note,
    };
}
function concise(value, limit) {
  const text = value.replaceAll('`', '').trim();
  return text.length <= limit ? text : text.slice(0, limit).replace(/\s+\S*$/, '') + '…';
}
const visitKey = 'stlm-v04-last-visit';
let previous,
  started = false;
try {
  previous = JSON.parse(localStorage.getItem(visitKey));
} catch {}
function summary() {
  const digest = $('#digest'),
    planning = $('#planning');
  digest.replaceChildren();
  planning.replaceChildren();
  if (!data.checked) return;
  const events = data.items
    .flatMap((t) => t.history.map((e) => ({ t, e })))
    .sort((a, b) => b.e.seq - a.e.seq);
  const marker = { time: Date.now(), seq: events[0]?.e.seq || 0, hash: data.build?.hash };
  const save = () => {
    try {
      localStorage.setItem(visitKey, JSON.stringify(marker));
    } catch {}
  };
  if (!started && !data.offline) {
    save();
    started = true;
  }
  const recent = events.filter(
    ({ e }) =>
      e.seq > (previous?.seq ?? marker.seq) &&
      ['block', 'submit', 'link', 'done', 'pass', 'revise', 'implement'].includes(e.action),
  );
  const headline = el('div', 'bar');
  headline.append(
    el('h2', '', previous ? 'Since your last visit' : 'Current overview'),
    el('small', '', previous ? 'Since ' + when(previous.time) : 'Your first visit on this browser'),
  );
  digest.append(headline);
  const grid = el('div', 'overview');
  function tile(label, text) {
    const node = el('div');
    node.append(el('div', 'eyebrow', label), el('p', '', text));
    grid.append(node);
    return node;
  }
  const b = data.build;
  if (b) {
    tile(
      (previous?.hash && previous.hash !== b.hash ? 'New on main · ' : 'Game on main · ') +
        b.hash.slice(0, 8),
      b.title,
    );
    const qa = data.items.find((t) => t.key === b.review);
    const blocked = data.items.filter((t) => t.state === 'blocked');
    const slot = tile(
      'Independent QA',
      data.offline
        ? 'Git status unavailable'
        : (b.status === 'Verified' ? 'Verified at this commit' : 'Verification pending · ' + b.status) +
            (blocked.length ? ' · ' + blocked.length + ' blocked tasks' : ''),
    );
    if (qa) slot.append(btn('Review ' + qa.key + ' →', () => show(qa), 'link'));
    for (const t of blocked.slice(0, 2)) slot.append(btn(t.key + ' · ' + t.title, () => show(t), 'link'));
  }
  const needs = data.items.filter(
    (t) => open(t) && ['Awaiting your review', 'Decisions and blockers'].includes(t.group),
  );
  const slot = tile(
    'Your decisions',
    needs.length ? needs.length + ' need attention' : 'No explicit blockers or approval requests.',
  );
  const requests = data.items.filter(
    (t) => open(t) && ['Feedback', 'Photo requests', 'Optional photos', 'Ideas'].includes(t.group),
  );
  const focus = needs[0] || requests.sort((a, b) => b.id - a.id)[0];
  if (focus)
    slot.append(
      btn(
        focus.key + ' · ' + (focus.kind === 'Feedback' ? concise(focus.detail, 105) : focus.title),
        () => show(focus),
        'link',
      ),
    );
  digest.append(grid);
  if (previous) {
    const updates = el('details', 'recent');
    updates.append(el('summary', '', recent.length + ' milestones and blockers since your visit'));
    for (const { t, e } of recent.slice(0, 15))
      updates.append(btn(e.actor + ' · ' + e.action + ' · ' + t.key + ' ' + t.title, () => show(t), 'link'));
    if (recent.length > 15) updates.append(el('small', '', 'Latest 15 shown. See History for more.'));
    digest.append(updates);
  }
  for (const b of data.backlog || []) {
    const box = el('div');
    box.append(
      el('h3', '', b.name),
      el('small', '', b.ready.length ? 'Active or ready · ' + b.ready.join(', ') : 'No ready work'),
    );
    for (const hint of b.hints) box.append(el('p', 'sub', hint));
    for (const draft of b.drafts) box.append(btn('Draft · ' + draft.title, () => form(draft), 'next'));
    planning.append(box);
  }
}
function render() {
  summary();
  const agents = $('#agents');
  agents.replaceChildren();
  const alerts = $('#conflicts');
  alerts.replaceChildren();
  for (const msg of data.conflicts || []) alerts.append(el('div', 'alert', msg));
  for (const a of data.agents) {
    const box = el('article'),
      title = el('div', 'bar'),
      name = el('div', 'row');
    agents.append(box);
    name.append(el('span', 'avatar ' + a.name, a.name[0]), el('h2', '', a.name));
    const f = a.fields || {};
    const tasks = data.items.filter((t) => t.assignee === a.name);
    const report = latestReport(a, tasks);
    const backlog = data.backlog?.find((b) => b.name === a.name);
    const quota = data.reports?.find((r) => r.actor === a.name && r.kind === 'quota');
    title.append(
      name,
      pill(
        report?.state ||
          (a.missing ? 'Unavailable' : a.stale ? 'Check handoff' : (f.State || 'No report').slice(0, 40)),
        report?.state === 'Blocked' ? 'blocked' : 'reported',
      ),
    );
    box.append(title);
    if (report) {
      box.append(
        el(
          'small',
          '',
          'Queue · ' +
            when(report.time) +
            (a.missing ? ' · Git unavailable' : a.pending ? ' · ' + a.pending + ' unmerged' : ''),
        ),
        el('div', 'topic', concise(report.title, 92)),
        el('p', '', concise(report.note, 145)),
      );
      if (report.task) box.append(btn('Full update →', () => show(report.task), 'link'));
      if (a.stale) box.append(el('small', '', 'Git handoff may be outdated · ' + a.head.slice(0, 8)));
    } else if (a.stale) {
      box.append(
        el('small', '', a.branch + ' · ' + a.head.slice(0, 8)),
        el(
          'div',
          'topic',
          a.behind
            ? a.behind + ' commits behind main'
            : a.pending
              ? a.pending + ' commits outside main'
              : 'In sync with main',
        ),
        el(
          'p',
          '',
          'The handoff may predate a commit.' +
            (a.edits ? ' ' + a.edits + ' local instruction edits.' : ' No local edits.'),
        ),
      );
    } else if (!a.missing) {
      box.append(
        el(
          'small',
          '',
          (a.draft ? 'Git draft · ' : 'Git handoff · ') +
            when(a.time) +
            (a.pending ? ' · ' + a.pending + ' unmerged' : ''),
        ),
      );
      box.append(
        el('div', 'topic', (f.Task || a.branch).split(' · ').slice(-1)[0]),
        el('p', '', f.Change || a.log.split('\n')[0]),
      );
    }
    if (backlog?.hints.length) box.append(el('small', '', backlog.hints[0]));
    if (quota && Date.now() - Date.parse(quota.created) < 5 * 3600000)
      box.append(el('small', '', 'Quota reported ' + when(quota.created) + ' · ' + concise(quota.note, 85)));
    const active = tasks.find((t) => t.status === 'active');
    if (active) box.append(btn('Open ' + active.key + ' →', () => show(active), 'next'));
    const mine = tasks.filter((t) => open(t) && t.status !== 'active');
    const next = mine.find((t) => t.status === 'ready');
    const tail = el('div', 'tail'),
      task = next || mine[0];
    const label = {
      waiting: 'Waiting for ' + task?.waiting.join(', '),
      blocked: 'Blocked · needs review',
      implemented: 'Implemented · awaiting submission',
      approval: 'Awaiting owner review',
    };
    tail.append(el('div', 'eyebrow', label[task?.status] || 'Next in queue'));
    if (task) tail.append(btn(task.key + ' · ' + task.title, () => show(task), 'next'));
    else tail.append(el('p', 'sub', 'Nothing else queued'));
    if (!a.missing)
      tail.append(
        btn('Report & commits →', () => {
          dialog(a.name + ' · ' + a.branch);
          body.append(
            el('small', '', 'Git handoff · ' + when(a.time) + (a.draft ? ' · draft' : '')),
            el('p', '', a.head?.slice(0, 8) + ' · ' + a.behind + ' behind main · ' + a.pending + ' ahead'),
          );
          if (a.stale)
            body.append(
              el(
                'div',
                'alert',
                'This handoff mentions pending work that may already be committed. Check the commits below.',
              ),
            );
          for (const field of [
            'Task',
            'Change',
            'Next action',
            'Blockers',
            'Needs',
            'Lesson',
            'Evidence',
            ...(quota ? [] : ['Quota']),
            'Photo',
            'Owner',
          ]) {
            if (f[field] && !/^none\b/i.test(f[field]))
              body.append(el('h3', '', field), el('p', '', f[field]));
          }
          if (quota) body.append(el('h3', '', 'Quota · ' + when(quota.created)), el('p', '', quota.note));
          body.append(el('small', '', a.edits + ' local edits · latest commits'), el('pre', '', a.log));
        }),
      );
    box.append(tail);
  }
  const inbox = (t) => t.assignee === 'Owner' || t.unread || t.state === 'approval';
  for (const b of document.querySelectorAll('[data-tab]')) {
    b.setAttribute('aria-pressed', String(tab === b.dataset.tab));
    const count = b.querySelector('b');
    if (count)
      count.textContent = data.items.filter((t) =>
        b.dataset.tab === 'queue'
          ? t.assignee !== 'Owner' && open(t)
          : inbox(t) && !['Possibly outdated', 'Archived'].includes(t.group) && (open(t) || t.unread),
      ).length;
  }
  const who = $('#who').value;
  const items = data.items.filter((t) => !who || [t.sender, t.assignee].includes(who));
  const list = $('#list');
  list.replaceChildren();
  $('#closed').parentElement.hidden = tab === 'activity';
  const groups = new Map();
  const display = (t, text, time, tag, style) => {
    const row = btn('', () => show(t), 'entry'),
      side = el('div', 'side'),
      center = el('div'),
      end = el('div', 'end');
    side.append(pill(tag, style), el('small', '', t.key + ' · ' + priority[t.priority]));
    center.append(el('strong', '', t.title));
    if (t.evidence) center.append(el('small', '', t.evidence));
    if (tab === 'inbox' && context(t)) center.append(el('small', '', context(t)));
    center.append(el('p', '', text));
    if (t.waiting.length) center.append(el('small', '', 'Waiting on ' + t.waiting.join(', ')));
    end.append(el('strong', '', t.sender + ' → ' + t.assignee), el('small', '', when(time)));
    row.append(side, center, end);
    if (tab === 'inbox') {
      const rows = groups.get(t.group) || [];
      rows.push(row);
      groups.set(t.group, rows);
    } else list.append(row);
  };
  if (tab === 'activity') {
    for (const { t, e } of items
      .flatMap((t) => t.history.map((e) => ({ t, e })))
      .sort((a, b) => b.e.seq - a.e.seq)
      .slice(0, 100))
      display(t, e.actor + ' · ' + e.note, e.created, e.action, e.action);
  } else
    for (const t of items) {
      if (tab === 'inbox' ? !inbox(t) : t.assignee === 'Owner') continue;
      if (!open(t) && !$('#closed').checked && !(tab === 'inbox' && t.unread)) continue;
      const event = tab === 'inbox' && t.lastUnread ? t.lastUnread : t.history.at(-1);
      const tag =
        t.assignee === 'Owner'
          ? t.kind
          : { done: 'Completed', blocked: 'Blocked', cancel: 'Cancelled', block: 'Blocked' }[event.action] ||
            'New reply';
      display(
        t,
        (t.unread && t.history.length > 1) || ['progress', 'block', 'done'].includes(event.action)
          ? event.actor + ' · ' + (event.note || event.action)
          : t.detail,
        event.created,
        tab === 'inbox'
          ? t.state === 'approval'
            ? 'Review'
            : tag
          : t.commit
            ? 'Committed'
            : t.review && t.state === 'done'
              ? 'Verified'
              : t.status,
        t.status,
      );
    }
  for (const name of [
    'Decisions and blockers',
    'Awaiting your review',
    'Agent updates',
    'Feedback',
    'Photo requests',
    'Optional photos',
    'Ideas',
    'Possibly outdated',
    'Archived',
  ]) {
    const rows = groups.get(name);
    if (!rows) continue;
    const section = el('details', 'group');
    section.open = expanded.get(name) ?? !['Possibly outdated', 'Archived'].includes(name);
    section.ontoggle = () => expanded.set(name, section.open);
    section.append(el('summary', '', name + ' · ' + rows.length), ...rows);
    list.append(section);
  }
  if (!list.children.length)
    list.append(
      el('p', 'empty', tab === 'inbox' ? 'No requests need your attention.' : 'No items match this view.'),
    );
}
for (const button of document.querySelectorAll('[data-tab]'))
  button.onclick = () => {
    tab = button.dataset.tab;
    render();
  };
const expanded = new Map();
$('#who').onchange = $('#closed').onchange = render;
refresh();
setInterval(() => refresh(), 10000);
