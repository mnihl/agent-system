import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { registry, connect, root, prompt } from './core/registry.mjs';
import { board, peek, summary, watchMonitor } from './core/workspace.mjs';

const hubPort = Number(process.env.HUB_PORT || 5391);
const oldPort = Number(process.env.COORDINATION_PORT || 5390);
if (![hubPort, oldPort].every((v) => Number.isSafeInteger(v) && v > 0 && v < 65536) || hubPort === oldPort)
  throw Error('Use two different local ports.');
const secret = () => randomBytes(24).toString('hex');
const entries = new Map();
const unavailable = [];
function failed(id, err) {
  unavailable.push(id);
  console.warn('Project unavailable', id, err.message);
}
for (const p of registry(root, failed).values()) {
  try {
    const q = connect(p);
    entries.set(p.id, { p, q, token: secret(), snapshot: { agents: [], conflicts: [] } });
  } catch (err) {
    failed(p.id, err);
  }
}
const dedicated = [...entries.values()].find((e) => e.p.legacy);
const actions = new Set([
  'create',
  'reply',
  'done',
  'cancel',
  'resume',
  'read',
  'priority',
  'archive',
  'restore',
  'revise',
]);
async function inspectEntry(e) {
  if (e.busy) return;
  e.busy = true;
  try {
    e.snapshot = e.monitor ? await e.monitor.sync() : await peek(e.p, e.q);
  } catch (err) {
    console.warn('Workspace inspection unavailable', e.p.id, err.message);
    e.snapshot = { ...e.snapshot, offline: true };
  } finally {
    e.busy = false;
  }
}
function listen(port, legacy = false) {
  const host = '127.0.0.1:' + port;
  const origin = 'http://' + host;
  const files = legacy
    ? { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' }
    : { '/': 'dashboard/index.html', '/hub.js': 'dashboard/hub.js', '/hub.css': 'dashboard/hub.css' };
  const server = createServer(async (req, res) => {
    function send(code, value, type = 'application/json') {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'",
      });
      res.end(type === 'application/json' ? JSON.stringify(value) : value);
    }
    try {
      if (req.headers.host !== host) return send(403, { error: 'Use the loopback address.' });
      if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
        return send(
          200,
          await readFile(join(root, files[req.url])),
          req.url === '/' ? 'text/html' : req.url.endsWith('js') ? 'text/javascript' : 'text/css',
        );
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Local access only.' });
      if (req.method === 'GET' && req.url === '/api') {
        if (legacy)
          return send(200, {
            ...dedicated.snapshot,
            agents: dedicated.snapshot.agents.map((a) => ({
              ...a,
              gameHash: a.buildHash,
              gameTitle: a.buildTitle,
            })),
            profile: {
              name: dedicated.p.name,
              branch: dedicated.p.branch,
              visitKey: dedicated.p.visitKey || dedicated.p.id + '-visit',
              link: dedicated.p.link,
              roles: dedicated.p.roles.map((r) => ({ name: r.actor, prompt: prompt(dedicated.p, r) })),
            },
            token: dedicated.token,
            ...board(dedicated.p, dedicated.q, dedicated.snapshot),
            reports: dedicated.q.reports(),
          });
        return send(200, {
          unavailable,
          legacyURL: 'http://127.0.0.1:' + oldPort + '/',
          projects: [...entries.values()].map((e) => ({
            ...summary(e.p, e.q, e.snapshot, e.monitor),
            token: e.token,
          })),
        });
      }
      const route = legacy ? null : /^\/api\/([a-z][a-z0-9-]*)(?:\/([1-9]\d*))?$/.exec(req.url);
      const e = legacy && req.url === '/api' ? dedicated : entries.get(route?.[1]);
      if (!e) return send(404, { error: 'Unknown project or route.' });
      if (req.method === 'GET' && route?.[2]) {
        const task = board(e.p, e.q, e.snapshot).items.find((t) => t.id === Number(route[2]));
        return task ? send(200, task) : send(404, { error: 'Unknown item.' });
      }
      if (req.method !== 'POST' || route?.[2]) return send(405, { error: 'Unsupported method.' });
      if (
        req.headers.origin !== origin ||
        req.headers['x-queue-token'] !== e.token ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: 'Project or session changed. Refresh first.' });
      req.setEncoding('utf8');
      let body = '';
      for await (const part of req) {
        body += part;
        if (body.length > 24000) return send(413, { error: 'Message too long.' });
      }
      const cmd = JSON.parse(body);
      if (!legacy && cmd.project !== e.p.id) return send(409, { error: 'Mismatched project.' });
      if (!legacy && cmd.action === 'import' && e.monitor)
        return send(200, { result: e.monitor.accept(cmd.key) });
      if (!actions.has(cmd.action)) throw Error('Unsupported owner operation.');
      if (cmd.action === 'create' && !e.p.roles.some((r) => r.actor === cmd.assignee))
        throw Error('Choose a project role.');
      if (!legacy && cmd.action !== 'create' && !Number.isSafeInteger(cmd.version))
        throw Error('Reopen this ticket before editing.');
      return send(200, { result: e.q.execute('Owner', cmd) });
    } catch (err) {
      send(400, { error: err.message });
    }
  });
  return new Promise((ok, fail) => {
    server.once('error', (err) => {
      if (legacy && err.code === 'EADDRINUSE') {
        console.log('Existing local service left alone.');
        ok(null);
      } else fail(err);
    });
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}
await listen(hubPort);
const attached = dedicated && (await listen(oldPort, true));
for (const e of entries.values())
  if (e.p.watch && (!e.p.legacy || attached)) e.monitor = watchMonitor(e.p, e.q);
function refresh() {
  for (const e of entries.values()) void inspectEntry(e);
}
refresh();
setInterval(refresh, 30000).unref();
console.log('Agent System v0.5 · http://127.0.0.1:' + hubPort + '/');
