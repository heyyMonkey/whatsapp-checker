import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCheck } from './lib/checker.js';
import { toCsv } from './lib/csv.js';
import { parseNumbers } from './lib/numbers.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3477;
const MAX_NUMBERS = 100;
const MAX_BODY = 200_000;

const randomPause = () => new Promise(done => setTimeout(done, 2000 + Math.random() * 3000));

export function createApp(wa, { pause = randomPause } = {}) {
  let job = { running: false, stopped: false, items: [] };

  function startCheck(text) {
    if (job.running) return 'A check is already running';
    if (wa.state.connection !== 'open') return 'Connect WhatsApp first';
    const items = parseNumbers(text);
    const count = items.filter(i => i.phone).length;
    if (!items.length) return 'Enter at least one number';
    if (count > MAX_NUMBERS) return `You can check up to ${MAX_NUMBERS} numbers per run, but the list has ${count}`;
    for (const item of items) item.status = 'waiting';
    const current = { running: true, stopped: false, items };
    job = current;
    runCheck(items, phone => wa.lookup(phone), { pause, isStopped: () => current.stopped })
      .finally(() => { current.running = false; });
    return null;
  }

  return http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json; charset=utf-8', headers = {}) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    try {
      // Other websites must not control the app through the user's browser
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, { error: 'Forbidden' });
      if (req.method === 'POST' && req.headers['content-type'] !== 'application/json') {
        return send(415, { error: 'JSON required' });
      }
      switch (`${req.method} ${req.url}`) {
        case 'GET /':
          return send(200, await readFile(path.join(ROOT, 'public', 'index.html'), 'utf8'), 'text/html; charset=utf-8',
            { 'X-Frame-Options': 'DENY' });
        case 'GET /api/state':
          return send(200, { app: 'whatsapp-checker', whatsapp: wa.state, running: job.running, items: job.items });
        case 'GET /api/results.csv':
          return send(200, toCsv(job.items), 'text/csv; charset=utf-8',
            { 'Content-Disposition': 'attachment; filename="whatsapp-results.csv"' });
        case 'POST /api/check': {
          const error = startCheck((await readJson(req)).text ?? '');
          return error ? send(400, { error }) : send(200, { ok: true });
        }
        case 'POST /api/stop':
          job.stopped = true;
          return send(200, { ok: true });
        case 'POST /api/logout':
          job.stopped = true;
          await wa.logout();
          return send(200, { ok: true });
        default:
          return send(404, { error: 'Not found' });
      }
    } catch (error) {
      send(error.status ?? 500, { error: error.message });
    }
  });
}

async function readJson(req) {
  const fail = message => Object.assign(new Error(message), { status: 400 });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw fail('The list is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
  } catch {
    throw fail('Invalid request');
  }
}

function openBrowser(url) {
  if (process.env.NO_OPEN || process.platform !== 'win32') return;
  spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
}

async function main() {
  const url = `http://127.0.0.1:${PORT}`;
  const { WhatsApp } = await import('./lib/whatsapp.js');
  const wa = new WhatsApp(path.join(ROOT, 'data', 'auth'));
  const server = createApp(wa);
  server.on('error', async error => {
    if (error.code !== 'EADDRINUSE') throw error;
    const running = await fetch(`${url}/api/state`).then(r => r.json()).catch(() => null);
    if (running?.app === 'whatsapp-checker') {
      console.log('The app is already running, opening the page.');
      openBrowser(url);
    } else {
      console.error(`Port ${PORT} is used by another program.`);
      process.exitCode = 1;
    }
  });
  // Connect only once we own the port: two copies with one login would kick each other out
  server.listen(PORT, '127.0.0.1', async () => {
    console.log(`Open: ${url}\nKeep this window open while you use the app.`);
    openBrowser(url);
    try {
      await wa.start();
    } catch (error) {
      wa.state = { connection: 'error', qr: null, account: null, message: error.message };
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
