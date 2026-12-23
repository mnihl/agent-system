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
    const sig = JSON.stringify([d.items, d.agents, d.reports, d.offline]);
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
function form() {
  dialog('Assign work');
  body.append($('#create').content.cloneNode(true));
  const form = $('#ticket');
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
  dialog('Connect each agent · v0.3.1');
  body.append(
    el(
      'p',
      '',
      'Paste the matching prompt once per session, including fresh sessions. Let the previous writer stop first. These prompts also upgrade sessions using v0.3.',
    ),
  );
  for (const role of ['Claude', 'Gemini', 'Codex']) {
    const folder = { Claude: 'stlm-worktrees/claude', Gemini: 'stlm-worktrees/gemini', Codex: 'stlm' }[role];
    const prompt = `Use Agent System v0.3.1 as ${role} in $HOME/${folder}. Read git show main:AGENTS.md and $HOME/agent-system/AGENTS.md now. Follow their reporting rules over any older checkout or batch instructions. For a fresh session also follow git show main:docs/resume.md. Check your worktree and run node "$HOME/agent-system/agent.mjs" ${role} inbox in PowerShell. Keep current assignments first, then claim the next ready in-scope task. Report routine progress and quota in the queue. Commit reviewable work with related tests and docs. Reserve standalone handoffs for session boundaries, serious blockers or recovery. Never push or add agent co-authors.`;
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
      event: t.history.findLast((e) => e.actor === a.name && ['done', 'block'].includes(e.action)),
    }))
    .filter(({ t, event }) => event && ['done', 'blocked'].includes(t.status))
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
      state: recent.t.status === 'blocked' ? 'Blocked' : 'Completed',
      time: recent.event.created,
      title: recent.t.key + ' · ' + recent.t.title,
      note: recent.event.note,
    };
}
function render() {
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
    const quota = data.reports?.find((r) => r.actor === a.name && r.kind === 'quota');
    title.append(
      name,
      pill(
        report?.state || (a.missing ? 'Unavailable' : f.State || 'No report'),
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
        el('div', 'topic', report.title),
        el('p', '', report.note),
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
    if (quota) box.append(el('small', '', 'Quota reported ' + when(quota.created) + ' · ' + quota.note));
    const active = tasks.find((t) => t.status === 'active');
    if (active) box.append(btn('Open ' + active.key + ' →', () => show(active), 'next'));
    const mine = tasks.filter((t) => open(t) && t.status !== 'active');
    const next = mine.find((t) => t.status === 'ready');
    const tail = el('div', 'tail'),
      task = next || mine[0];
    const label = {
      waiting: 'Waiting for ' + task?.waiting.join(', '),
      blocked: 'Blocked · needs review',
    };
    tail.append(el('div', 'eyebrow', label[task?.status] || 'Next in queue'));
    if (task) tail.append(btn(task.key + ' · ' + task.title, () => show(task), 'next'));
    else tail.append(el('p', 'sub', 'Nothing else queued'));
    if (!a.missing)
      tail.append(
        btn('Report & commits →', () => {
          dialog(a.name + ' · ' + a.branch);
          body.append(el('small', '', 'Git handoff · ' + when(a.time) + (a.draft ? ' · draft' : '')));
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
          body.append(el('small', '', a.edits + ' local edits · latest commits'), el('pre', '', a.log));
        }),
      );
    box.append(tail);
  }
  const inbox = (t) => t.assignee === 'Owner' || t.unread;
  for (const b of document.querySelectorAll('[data-tab]')) {
    b.setAttribute('aria-pressed', String(tab === b.dataset.tab));
    const count = b.querySelector('b');
    if (count)
      count.textContent = data.items.filter((t) =>
        b.dataset.tab === 'queue' ? t.assignee !== 'Owner' && open(t) : inbox(t) && (open(t) || t.unread),
      ).length;
  }
  const who = $('#who').value;
  const items = data.items.filter((t) => !who || [t.sender, t.assignee].includes(who));
  const list = $('#list');
  list.replaceChildren();
  $('#closed').parentElement.hidden = tab === 'activity';
  const display = (t, text, time, tag, style) => {
    const row = btn('', () => show(t), 'entry'),
      side = el('div', 'side'),
      center = el('div'),
      end = el('div', 'end');
    side.append(pill(tag, style), el('small', '', t.key + ' · ' + priority[t.priority]));
    center.append(el('strong', '', t.title));
    if (tab === 'inbox' && context(t)) center.append(el('small', '', context(t)));
    center.append(el('p', '', text));
    if (t.waiting.length) center.append(el('small', '', 'Waiting on ' + t.waiting.join(', ')));
    end.append(el('strong', '', t.sender + ' → ' + t.assignee), el('small', '', when(time)));
    row.append(side, center, end);
    list.append(row);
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
        tab === 'inbox' ? tag : t.status,
        t.status,
      );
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
$('#who').onchange = $('#closed').onchange = render;
refresh();
setInterval(() => refresh(), 10000);
