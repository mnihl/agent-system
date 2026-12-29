const $ = (s) => document.querySelector(s);
const el = (tag, cls = '', text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};
function node(tag, cls, ...children) {
  const e = el(tag, cls);
  e.append(...children);
  return e;
}
function button(title, fn, cls = '') {
  const b = el('button', cls, title);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function anchor(title, url, cls = 'link') {
  const a = el('a', cls, title);
  a.href = url;
  return a;
}
function select(entries, value, fn) {
  const s = el('select');
  for (const [v, t] of entries) s.add(new Option(t, v));
  if (value) s.value = value;
  if (fn) s.onchange = () => fn(s.value);
  return s;
}
const small = (text) => el('small', '', text);
const pill = (text, cls = text) => el('span', 'pill ' + cls, text);
const format = (t) =>
  new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const open = (t) => !['done', 'cancelled'].includes(t.state);
const active = (t) => t.state === 'active';
const label = (t) =>
  ({ approval: 'Awaiting review', active: 'In progress', open: 'Ready' })[t.status] ||
  t.status[0].toUpperCase() + t.status.slice(1);
const mine = (t) => (t.assignee === 'Owner' && open(t)) || t.state === 'approval' || t.unread;
const older = (t) => ['Archived', 'Possibly outdated'].includes(t.group);
const inbox = (t) => mine(t) && !older(t);
const role = (p, id) => p.roles.find((r) => r.actor === id);
const who = (p, id) => role(p, id)?.agent || id;
const dot = (p) => el('span', 'dot c' + (data.projects.indexOf(p) % 4));
const projectLabel = (p) => node('span', 'row', dot(p), p.name);
const panel = (rows, empty = 'No items here.') =>
  node('div', 'panel', ...(rows.length ? rows : [el('p', 'empty', empty)]));
const section = (title, body, more = '') =>
  node('section', '', node('div', 'bar', el('h2', '', title), more), body);
const actions = (...a) => node('div', 'actions', ...a);
const priority = ['', 'High', 'Normal', 'Low'];
const modal = $('#modal'),
  body = $('#body'),
  view = $('#content');
let data = { projects: [] },
  signature = '',
  loading = false,
  filter = 'open',
  selectedRole = '',
  limit = 40,
  opening = 0;
const seen = new Map(),
  expanded = new Set();
const path = () => location.hash.slice(1) || 'home';
const current = () => data.projects.find((p) => path() === 'p/' + p.id);
function title(heading, sub) {
  $('h1').textContent = heading;
  $('#subtitle').textContent = sub;
  document.title = heading + ' · Agent system';
}
function all(ps = data.projects) {
  return ps.flatMap((p) => p.items.map((t) => ({ p, t })));
}
const sortByTime = (a, b) => b.t.updated.localeCompare(a.t.updated);
function activity(ps = data.projects) {
  return ps
    .flatMap((p) => p.recent.map((e) => ({ p, e })))
    .sort((a, b) => b.e.created.localeCompare(a.e.created) || b.e.seq - a.e.seq);
}
function visit() {
  for (const p of data.projects)
    if (!seen.has(p.id)) {
      const key = 'agent-system-v05:' + p.id;
      const last = p.recent[0]?.seq || 0;
      let previous = last;
      try {
        const val = localStorage.getItem(key);
        if (val !== null) previous = Number(val);
        localStorage.setItem(key, String(last));
      } catch {}
      seen.set(p.id, previous);
    }
}
function navigation(rows) {
  const n = $('#nav');
  n.replaceChildren();
  const icons = {
    home: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    inbox: 'M3 13l4-9h10l4 9v7H3z M3 13h6l1 3h4l1-3h6',
    work: 'M4 6l2 2 4-5M4 15l2 2 4-5M13 6h8M13 15h8',
    activity: 'M2 12h5l3-9 4 18 3-9h5',
    usage: 'M4 20v-6m7 6V4m7 16V9',
  };
  for (const [id, name] of Object.entries({
    home: 'Overview',
    inbox: 'Inbox',
    work: 'Work queue',
    activity: 'Activity',
    usage: 'Usage',
  })) {
    const a = anchor(name, '#' + id, path() === id ? 'on' : '');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(icon.namespaceURI, 'path');
    shape.setAttribute('d', icons[id]);
    icon.append(shape);
    a.prepend(icon);
    const count = rows.filter(({ t }) => inbox(t)).length;
    if (id === 'inbox' && count) a.append(el('b', '', count));
    n.append(a);
  }
  $('#projects').replaceChildren(
    ...data.projects.map((p) => {
      const a = anchor(p.name, '#p/' + p.id, current() === p ? 'on' : '');
      a.prepend(dot(p));
      return a;
    }),
  );
}
function feed(p, t, e) {
  const b = button('', () => ticket(p, t.id), 'feed');
  b.append(
    node(
      'div',
      'bar',
      small(p.name + ' / ' + t.key),
      pill(e ? e.action : t.assignee === 'Owner' ? t.kind : label(t), e?.action || t.status),
    ),
    el('strong', 'clamp', t.title),
    el('span', 'muted clamp', e ? e.note || who(p, e.actor) : t.note),
    small(who(p, e?.actor || t.assignee) + ' · ' + format(e?.created || t.updated)),
  );
  return b;
}
function itemRow({ p, t }) {
  const row = button('', () => ticket(p, t.id), 'ticket');
  row.append(
    node('div', '', pill(label(t), t.status), small(t.key + ' · ' + priority[t.priority])),
    node(
      'div',
      '',
      el('strong', 'clamp', t.title),
      el('div', 'muted clamp', t.evidence || t.note),
      t.waiting.length ? small('Needs ' + t.waiting.join(', ')) : '',
    ),
    node('div', 'right', el('strong', '', who(p, t.assignee)), small(p.name), small(format(t.updated))),
  );
  return row;
}
function overview(rows) {
  title('Overview', 'Work across ' + data.projects.length + ' projects, on this computer.');
  const needs = rows.filter(({ t }) => inbox(t)).sort(sortByTime);
  const progress = rows.filter(({ t }) => active(t)).sort(sortByTime);
  const blocked = rows.filter(({ t }) => t.state === 'blocked');
  const fresh = activity().filter(({ p, e }) => e.seq > seen.get(p.id));
  const metrics = node('div', 'stats');
  for (const [name, count, url, f] of [
    ['In progress', progress.length, 'work', 'active'],
    ['Your inbox', needs.length, 'inbox'],
    ['Blocked', blocked.length, 'work', 'blocked'],
    ['New updates', fresh.length, 'activity', 'new'],
  ]) {
    const b = button(
      '',
      () => {
        filter = f || 'open';
        location.hash = url;
        render();
      },
      'tile',
    );
    b.append(node('div', 'bar', el('span', '', name), el('span', '', '↗')), el('strong', '', count));
    metrics.append(b);
  }
  view.append(metrics);
  const projects = [...data.projects]
    .sort((a, b) => b.items.filter(open).length - a.items.filter(open).length)
    .map((p) => {
      const row = anchor('', '#p/' + p.id, 'project');
      row.append(
        node('div', 'projectname', dot(p), node('div', '', el('strong', '', p.name), small(p.category))),
      );
      for (const r of p.roles) {
        const t =
          p.items.find((t) => t.assignee === r.actor && active(t)) ||
          p.items.find((t) => t.assignee === r.actor && t.state === 'approval') ||
          p.items.find((t) => t.assignee === r.actor && t.status === 'ready') ||
          p.items.find((t) => t.assignee === r.actor && open(t));
        row.append(
          node('div', 'person', r.agent, small(r.label), t ? pill(label(t), t.status) : pill('No task')),
        );
      }
      row.append(el('span', '', '→'));
      return row;
    });
  view.append(section('Projects', panel(projects), small('Last reported state')));
  const latest = fresh.length ? fresh : activity();
  const split = node(
    'div',
    'split',
    section(
      'In progress',
      panel(
        progress.map(({ p, t }) => feed(p, t)),
        'No active claims.',
      ),
      anchor('All work →', '#work'),
    ),
    section(
      'Your inbox',
      panel(
        needs.slice(0, 3).map(({ p, t }) => feed(p, t)),
        'No outstanding requests.',
      ),
      anchor('Open inbox →', '#inbox'),
    ),
  );
  view.append(split);
  view.append(
    section(
      fresh.length ? 'Since your last visit' : 'Recent activity',
      panel(
        latest.slice(0, 4).map(({ p, e }) => feed(p, e, e)),
        'No activity yet.',
      ),
      anchor('All activity →', '#activity'),
    ),
  );
  suggestions(data.projects);
}
function suggestions(ps) {
  const rows = ps.flatMap((p) => p.roles.flatMap((r) => (r.drafts || []).map((d) => ({ p, r, d }))));
  if (!rows.length) return;
  view.append(
    section(
      'Suggested work',
      panel(
        rows.map(({ p, r, d }) => {
          const b = button('', () => assign(p, d), 'feed');
          b.append(
            node('div', 'bar', small(p.name + ' · ' + r.agent + ' / ' + r.label), pill('Draft')),
            el('strong', '', d.title),
            small(d.detail),
          );
          return b;
        }),
      ),
      small('Review a draft before assigning it.'),
    ),
  );
}
function queue(ps) {
  const roleSelect =
    ps.length === 1
      ? select([['', 'All roles'], ...ps[0].roles.map((r) => [r.actor, r.label])], selectedRole, (x) => {
          selectedRole = x;
          limit = 40;
          render();
        })
      : null;
  const options = [
    ['open', 'Open tasks'],
    ['active', 'In progress'],
    ['ready', 'Ready'],
    ['waiting', 'Waiting'],
    ['blocked', 'Blocked'],
    ['implemented', 'Implemented'],
    ['approval', 'Awaiting review'],
    ['closed', 'Closed'],
    ['all', 'All tasks'],
  ];
  const state = select(options, filter, (x) => {
    filter = x;
    limit = 40;
    render();
  });
  state.setAttribute('aria-label', 'Task state');
  if (roleSelect) roleSelect.setAttribute('aria-label', 'Role');
  const rows = all(ps).filter(
    ({ t }) =>
      t.assignee !== 'Owner' &&
      (!selectedRole || t.assignee === selectedRole) &&
      (filter === 'all' ||
        (filter === 'open' ? open(t) : filter === 'closed' ? !open(t) : t.status === filter)),
  );
  const rank = ['active', 'approval', 'blocked', 'implemented', 'ready', 'waiting', 'done', 'cancelled'];
  rows.sort(
    (a, b) =>
      rank.indexOf(a.t.status) - rank.indexOf(b.t.status) ||
      a.t.priority - b.t.priority ||
      (open(a.t) ? a.t.id - b.t.id : sortByTime(a, b)),
  );
  const content = panel(rows.slice(0, limit).map(itemRow), 'No matching assignments.');
  if (rows.length > limit)
    content.append(
      button(
        'Show more',
        () => {
          limit += 40;
          render();
        },
        'feed',
      ),
    );
  view.append(
    section('Work queue · ' + rows.length, content, actions(...(roleSelect ? [roleSelect] : []), state)),
  );
}
function inboxView(ps) {
  const groups = new Map();
  for (const { p, t } of all(ps)
    .filter(({ t }) => mine(t))
    .sort(sortByTime)) {
    if (!groups.has(t.group)) groups.set(t.group, []);
    groups.get(t.group).push(feed(p, t));
  }
  const root = el('div', 'panel');
  for (const [name, rows] of [...groups].sort(([a], [b]) => groupRank(a) - groupRank(b))) {
    const d = node('details', '', el('summary', '', name + ' · ' + rows.length), panel(rows));
    d.open = expanded.has(name) !== groupRank(name) < 7;
    d.ontoggle = () => {
      if (!d.isConnected) return;
      if (d.open !== groupRank(name) < 7) expanded.add(name);
      else expanded.delete(name);
    };
    root.append(d);
  }
  view.append(section('Inbox', groups.size ? root : panel([], 'Nothing needs your attention.')));
}
function groupRank(name) {
  return [
    'Decisions and blockers',
    'Awaiting your review',
    'Agent updates',
    'Feedback',
    'Photo requests',
    'Optional photos',
    'Ideas',
    'Possibly outdated',
    'Archived',
  ].indexOf(name);
}
function project(p) {
  title(p.name, p.description || p.category);
  const header = actions(
    button('Assign here', () => assign(p), 'primary'),
    button('Setup prompts', () => setup(p)),
  );
  if (p.legacy) header.append(anchor('Project dashboard ↗', data.legacyURL, 'button'));
  view.append(header);
  if (p.build)
    view.append(
      section(
        'Latest build check',
        node(
          'div',
          'note',
          el('strong', '', p.build.title),
          small(' · ' + p.build.hash.slice(0, 8) + ' · ' + p.build.status),
        ),
      ),
    );
  const people = p.roles.map((r) => {
    const row = el('div', 'role');
    const claim = p.items.find((t) => active(t) && t.assignee === r.actor);
    const t = claim || p.items.find((t) => t.key === r.next);
    row.append(
      node('div', 'bar', el('h3', '', r.agent), pill(r.writer ? 'Writer' : 'Read only')),
      el('div', 'label', r.label),
      small(r.scope),
    );
    if (r.git)
      row.append(
        small(
          r.git.missing
            ? 'Git unavailable'
            : r.git.branch + ' · ' + r.git.head?.slice(0, 8) + ' · ' + r.git.edits + ' local edits',
        ),
      );
    if (r.git?.mismatch || r.git?.stale)
      row.append(
        el('div', 'error', r.git.mismatch ? 'Check branch before editing.' : 'Handoff may predate Git.'),
      );
    if (t)
      row.append(
        button((claim ? 'Active' : 'Next') + ' · ' + t.key + ' ' + t.title, () => ticket(p, t.id), 'link'),
      );
    if (!t && r.progress) row.append(small(r.progress.note));
    for (const hint of r.hints || []) row.append(small(hint));
    return row;
  });
  view.append(section('Roles', node('div', 'people', ...people), small('Integration · ' + p.branch)));
  queue([p]);
  inboxView([p]);
  suggestions([p]);
  if (p.suggestions?.length) {
    const details = node(
      'details',
      'panel',
      el('summary', '', 'Pre-upgrade suggestions · ' + p.suggestions.length),
    );
    for (const s of p.suggestions)
      details.append(
        node(
          'div',
          'feed',
          el('strong', '', s.title),
          small(s.detail),
          button(
            s.kind === 'qa' ? 'Queue review' : 'Import request',
            () => {
              if (confirm('Add this to ' + p.name + '?')) post(p, { action: 'import', key: s.key });
            },
            'link',
          ),
        ),
      );
    view.append(details);
  }
}
function usage() {
  title(
    'Usage',
    'Last reported allowances. Reports may describe the same subscription and are never added together.',
  );
  const rows = data.projects
    .flatMap((p) => p.roles.map((r) => ({ p, r })))
    .sort((x, y) => x.r.agent.localeCompare(y.r.agent));
  view.append(
    panel(
      rows.map(({ p, r }) =>
        node(
          'div',
          'feed',
          node('div', 'bar', el('strong', '', r.agent + ' · ' + p.name), small(r.label)),
          el('p', '', r.quota?.note || 'No report'),
          small(r.quota ? 'Reported ' + format(r.quota.created) : 'Allowance unknown'),
        ),
      ),
    ),
  );
}
function render() {
  const rows = all();
  navigation(rows);
  view.replaceChildren();
  $('#setup').disabled = $('#add').disabled = !data.projects.length;
  if (!data.projects.length) {
    if (data.unavailable?.length) {
      title('Projects unavailable', 'Check local registration and the server log before restarting.');
      return;
    }
    title(
      'Connect your first project',
      'Choose a folder for your project. Its roles and instructions stay in that folder.',
    );
    view.append(
      node(
        'section',
        'panel',
        el('h2', '', 'Register a project'),
        el('p', '', 'From the coordination tool folder, replace the example path and ID with your own.'),
        el('pre', '', 'node register.mjs "C:/Projects/example" --init example'),
        el(
          'p',
          '',
          'Already have .agent-system/project.json? Omit --init and the ID. Review the project file and restart the dashboard with node server.mjs.',
        ),
      ),
    );
    return;
  }
  const p = current();
  if (p) project(p);
  else if (path() === 'inbox') {
    title('Your inbox', 'Decisions, review requests and replies grouped across projects.');
    inboxView(data.projects);
  } else if (path() === 'work') {
    title('Work queue', 'Assignments from all projects. Each ticket belongs to one queue.');
    queue(data.projects);
  } else if (path() === 'usage') usage();
  else if (path() === 'activity') {
    const recent = filter === 'new';
    title(recent ? 'Since your last visit' : 'Activity', 'Up to 80 recent events from each project.');
    const rows = activity().filter(({ p, e }) => !recent || e.seq > seen.get(p.id));
    view.append(
      section(
        'Updates · ' + rows.length,
        panel(
          rows.map(({ p, e }) => feed(p, e, e)),
          'No new events.',
        ),
        button(recent ? 'All activity' : 'Since last visit', () => {
          filter = recent ? 'open' : 'new';
          render();
        }),
      ),
    );
  } else overview(rows);
}

function dialog(name) {
  $('#heading').textContent = name;
  $('#error').textContent = '';
  body.replaceChildren();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
async function request(path, options) {
  const r = await fetch(path, { cache: 'no-store', ...options });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Try refreshing.');
  return d;
}
async function refresh(force = false) {
  if (loading && !force) return;
  const id = ++revision;
  loading = true;
  try {
    const next = await request('/api');
    if (id !== revision) return;
    data = next;
    visit();
    const sig = JSON.stringify(data, (k, v) => (k === 'checked' ? undefined : v));
    if (sig !== signature || force) {
      render();
      signature = sig;
    }
    $('#connected').textContent =
      'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const offline = data.projects.filter((p) => p.offline).map((p) => p.name);
    $('#warning').textContent = offline.length
      ? 'Git unavailable for ' + offline.join(', ') + '. Queue access remains available.'
      : '';
    if (data.unavailable?.length)
      $('#warning').textContent +=
        ' Unavailable projects — ' + data.unavailable.join(', ') + '. Check the server log.';
  } catch (e) {
    $('#connected').textContent = 'Refresh failed';
    $('#warning').textContent = 'Could not refresh the workspace. ' + e.message;
  } finally {
    if (id === revision) loading = false;
  }
}
let saving = false,
  revision = 0;
async function post(p, cmd) {
  if (saving) return;
  saving = true;
  try {
    await request('/api/' + p.id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Queue-Token': p.token },
      body: JSON.stringify({ ...cmd, project: p.id }),
    });
    modal.close();
    if (cmd.action === 'create') {
      filter = 'open';
      selectedRole = '';
      location.hash = 'p/' + p.id;
    }
    await refresh(true);
  } catch (e) {
    $(modal.open ? '#error' : '#warning').textContent = e.message;
  } finally {
    saving = false;
  }
}
function field(name, input) {
  return node('label', '', name, input);
}
function scoped(p, fn) {
  const choose = select(
    data.projects.map((p) => [p.id, p.name]),
    p?.id,
    (id) => fn(data.projects.find((p) => p.id === id)),
  );
  if (!p) choose.insertBefore(new Option('Choose a project…', '', '', true), choose.firstChild);
  body.append(field('Project', choose));
}
function assign(p, draft) {
  dialog('Assign work');
  scoped(p, assign);
  if (!p) return;
  const form = el('form');
  const title = el('input');
  title.required = true;
  title.maxLength = 160;
  title.value = draft?.title || '';
  const detail = el('textarea');
  detail.maxLength = 2000;
  detail.required = true;
  detail.rows = 4;
  detail.value = draft?.detail || '';
  const target = select(
    p.roles.map((r) => [r.actor, r.label + ' · ' + r.agent + (r.writer ? '' : ' (read only)')]),
    draft?.assignee,
  );
  const kind = select([
    ['Task', 'Task'],
    ['Request', 'Request'],
  ]);
  const rank = select(
    [
      ['1', 'High'],
      ['2', 'Normal'],
      ['3', 'Low'],
    ],
    '2',
  );
  form.append(
    field('Title', title),
    field('Assign to', target),
    actions(field('Type', kind), field('Priority', rank)),
    field('Instructions and acceptance checks', detail),
  );
  const deps = node('fieldset', '', el('legend', '', 'Wait for these tickets in ' + p.name));
  for (const t of p.items.filter((t) => open(t) && !t.archived)) {
    const box = el('input');
    box.type = 'checkbox';
    box.value = t.id;
    deps.append(node('label', 'inline', box, t.key + ' · ' + t.title));
  }
  if (deps.children.length > 1) form.append(deps);
  const send = el('button', 'primary', 'Assign in ' + p.name);
  form.append(small('An assignment grants no Git, deployment or publishing permissions.'), send);
  form.onsubmit = (e) => {
    e.preventDefault();
    post(p, {
      action: 'create',
      title: title.value,
      detail: detail.value,
      assignee: target.value,
      priority: rank.value,
      kind: kind.value,
      deps: [...deps.querySelectorAll('input:checked')].map((e) => e.value),
    });
  };
  body.append(form);
}
function setup(p) {
  dialog('Agent setup');
  scoped(p, setup);
  if (!p) return;
  body.append(
    small(
      'Only start a new writer after the previous writer stops. Existing sessions can continue unchanged.',
    ),
  );
  for (const r of p.roles) {
    const b = button('Copy prompt', async () => {
      try {
        await navigator.clipboard.writeText(r.prompt);
        b.textContent = 'Copied';
      } catch {
        b.textContent = 'Select the text below';
      }
    });
    body.append(node('div', 'bar', el('h3', '', r.agent + ' · ' + r.label), b), el('pre', '', r.prompt));
  }
}
async function ticket(p, id) {
  const n = ++opening;
  dialog(p.name + ' · Loading…');
  try {
    const t = await request('/api/' + p.id + '/' + id);
    if (n !== opening || !modal.open) return;
    dialog(p.name + ' / ' + t.key + ' · ' + t.title);
    const input = el('textarea');
    input.rows = 3;
    input.maxLength = 2000;
    input.placeholder = 'Reply or explain your decision';
    input.setAttribute('aria-label', 'Response');
    const action = (a, note) => post(p, { action: a, note, id: t.id, version: t.version });
    body.append(
      actions(
        pill(label(t), t.status),
        small(who(p, t.sender) + ' → ' + who(p, t.assignee) + ' · ' + t.kind + ' · ' + priority[t.priority]),
      ),
    );
    if (t.evidence) body.append(el('div', 'note', t.evidence));
    if (t.status === 'approval')
      body.append(
        el(
          'p',
          'error',
          'Review the diff and give explicit commit approval in the agent chat. A reply here grants no approval. Each merge needs separate permission.',
        ),
      );
    if (t.group === 'Possibly outdated')
      body.append(small('This imported request may have been superseded. Verify it before answering.'));
    if (t.deps.length)
      body.append(
        actions(
          small('Depends on'),
          ...t.deps.map((k) =>
            button(k + (t.waiting.includes(k) ? ' · waiting' : ' · done'), () =>
              ticket(p, Number(k.slice(2))),
            ),
          ),
        ),
      );
    for (const e of t.history)
      body.append(
        node('div', 'history', small(who(p, e.actor) + ' · ' + e.action + ' · ' + format(e.created)), e.note),
      );
    const controls = actions();
    if (open(t)) {
      const row = actions(small('Priority'));
      for (const v of [1, 2, 3]) {
        const b = button(priority[v], () => action('priority', v));
        b.disabled = v === t.priority;
        row.append(b);
      }
      body.append(row);
      if (t.assignee === 'Owner' && t.status === 'ready')
        controls.append(button('Answer & close', () => action('done', input.value), 'primary'));
      if (t.history[0].action === 'reported')
        controls.append(
          button(t.archived ? 'Restore' : 'Archive', () => action(t.archived ? 'restore' : 'archive')),
        );
      if (t.status === 'blocked')
        controls.append(button('Return to queue', () => action('resume', input.value)));
      if (['implemented', 'approval'].includes(t.state))
        controls.append(button('Request changes', () => action('revise', input.value)));
      controls.append(
        button('Cancel with reason', () => {
          if (!input.value.trim()) $('#error').textContent = 'Enter the reason first.';
          else if (confirm('Cancel ' + p.name + ' / ' + t.key + '?')) action('cancel', input.value);
        }),
      );
    }
    controls.append(button('Reply', () => action('reply', input.value)));
    if (t.unread) controls.append(button('Mark read', () => action('read')));
    body.append(
      field('Response', input),
      controls,
      small('Replies go to this project only. Paused agents read them when resumed.'),
    );
  } catch (e) {
    $('#error').textContent = e.message;
  }
}
$('#day').textContent = new Date().toLocaleDateString('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
$('#setup').onclick = () => setup(current());
$('#add').onclick = () => assign(current());
$('#close').onclick = () => modal.close();
modal.onclose = () => opening++;
window.onhashchange = () => {
  selectedRole = '';
  limit = 40;
  if (!['activity', 'work'].includes(path()) || (path() === 'work' && filter === 'new')) filter = 'open';
  render();
  window.scrollTo(0, 0);
};
refresh();
setInterval(() => refresh(), 15000);
