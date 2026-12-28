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
    if (job.running) return 'Проверка уже идёт';
    if (wa.state.connection !== 'open') return 'Сначала подключи WhatsApp';
    const items = parseNumbers(text);
    const count = items.filter(i => i.phone).length;
    if (!items.length) return 'Введи хотя бы один номер';
    if (count > MAX_NUMBERS) return `За один запуск можно проверить до ${MAX_NUMBERS} номеров, а в списке ${count}`;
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
      // Чужие сайты не должны управлять программой через браузер пользователя
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, { error: 'Запрещено' });
      if (req.method === 'POST' && req.headers['content-type'] !== 'application/json') {
        return send(415, { error: 'Нужен JSON' });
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
          return send(404, { error: 'Не найдено' });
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
    if (size > MAX_BODY) throw fail('Слишком большой список');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
  } catch {
    throw fail('Неверный запрос');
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
      console.log('Программа уже запущена, открываю страницу.');
      openBrowser(url);
    } else {
      console.error(`Порт ${PORT} занят другой программой.`);
      process.exitCode = 1;
    }
  });
  // Подключаемся только после захвата порта: две копии с одним входом выбивали бы друг друга
  server.listen(PORT, '127.0.0.1', async () => {
    console.log(`Открыто: ${url}\nНе закрывай это окно, пока пользуешься программой.`);
    openBrowser(url);
    try {
      await wa.start();
    } catch (error) {
      wa.state = { connection: 'error', qr: null, account: null, message: error.message };
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
