import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openQueue } from './queue.mjs';
import { inspect } from './status.mjs';
import { plan } from './planning.mjs';

const db = openQueue();
const token = randomBytes(24).toString('hex');
const port = Number(process.env.COORDINATION_PORT || 5390);
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
let snapshot = { agents: [], conflicts: [] },
  checking = false;
async function sync() {
  if (checking) return;
  checking = true;
  try {
    snapshot = await inspect(db);
  } catch (error) {
    console.error('Git inspection failed', error.message);
    snapshot = { ...snapshot, offline: true };
  } finally {
    checking = false;
  }
}
sync();
setInterval(sync, 20000).unref();
const files = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' };
createServer(async (req, res) => {
  function send(status, data, mime = 'application/json') {
    res.writeHead(status, {
      'Content-Type': mime + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'",
    });
    res.end(mime === 'application/json' ? JSON.stringify(data) : data);
  }
  if (req.headers.host !== host) return send(403, { error: 'Use the loopback address.' });
  try {
    if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
      return send(
        200,
        await readFile(join(import.meta.dirname, files[req.url])),
        req.url === '/' ? 'text/html' : req.url.endsWith('js') ? 'text/javascript' : 'text/css',
      );
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Local access only.' });
    if (req.method === 'GET' && req.url === '/api') {
      return send(200, { ...snapshot, token, ...plan(db.items(), snapshot), reports: db.reports() });
    }
    if (req.method === 'POST' && req.url === '/api') {
      if (
        req.headers.origin !== origin ||
        req.headers['x-queue-token'] !== token ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: 'Reload the dashboard and try again.' });
      let body = '';
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 24000) return send(413, { error: 'Message too long.' });
      }
      const command = JSON.parse(body);
      if (
        ![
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
        ].includes(command.action)
      )
        throw Error('Unknown action');
      return send(200, { result: db.execute('Owner', command) });
    }
    send(404, { error: 'Not found' });
  } catch (e) {
    send(400, { error: e.message });
  }
}).listen(port, '127.0.0.1', () => console.log('Agent System v0.4 • ' + origin + ' • Ctrl+C to stop'));
