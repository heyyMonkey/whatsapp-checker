import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { classifyReply, runCheck } from '../lib/checker.js';
import { toCsv } from '../lib/csv.js';
import { parseNumbers } from '../lib/numbers.js';
import { createApp } from '../server.js';

const phones = text => parseNumbers(text).map(i => i.phone);

test('номера приводятся к одному виду, повторы убираются', () => {
  assert.deepEqual(phones('+7 (999) 123-45-67\r\n8 999 123 45 67\n79991234567\n\n+44 20 7946 0958'), ['+79991234567', '+442079460958']);
  assert.deepEqual(phones('0049 151 23456789, \u202A+7 999 765‑43‑21\u202C'), ['+4915123456789', '+79997654321']);
});
test('+8… не превращается в +7', () => assert.deepEqual(phones('+84 912 345 678'), ['+84912345678']));
test('неверные номера отмечаются', () => {
  assert.deepEqual(phones('привет\n9991234567\n12\n+7999123\n1234567890123456\n0501234567'), Array(6).fill(null));
});

const reply = user => ({ tag: 'iq', attrs: { type: 'result' }, content: [{ tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {}, content: user }] }] });
const contact = (type, content) => [{ tag: 'user', attrs: {}, content: [{ tag: 'contact', attrs: { type }, content }] }];
test('ответ: есть, нет, неверный', () => {
  assert.equal(classifyReply(reply(contact('in'))), 'yes');
  assert.equal(classifyReply(reply(contact('out'))), 'no');
  assert.equal(classifyReply(reply(contact('invalid'))), 'invalid');
});
test('пустой ответ и ошибка - не «нет»', () => {
  assert.equal(classifyReply(undefined), 'unknown');
  assert.equal(classifyReply(reply([])), 'unknown');
  assert.equal(classifyReply(reply(contact('out', [{ tag: 'error', attrs: { code: '429' } }]))), 'unknown');
  const r = reply(contact('out'));
  r.content[0].content.unshift({ tag: 'result', attrs: {}, content: [{ tag: 'contact', attrs: {}, content: [{ tag: 'error', attrs: {} }] }] });
  assert.equal(classifyReply(r), 'unknown');
});

const five = () => parseNumbers([1, 2, 3, 4, 5].map(n => `+7999000000${n}`).join('\n'));
test('после трёх ошибок подряд запросы прекращаются', async () => {
  const items = five();
  let calls = 0;
  await runCheck(items, async () => { calls++; throw new Error('обрыв'); }, { pause: async () => {} });
  assert.equal(calls, 3);
  assert.ok(items.every(i => i.status === 'unknown'));
});
test('остановка прекращает запросы', async () => {
  const items = five();
  let calls = 0;
  await runCheck(items, async () => { calls++; return 'no'; }, { pause: async () => {}, isStopped: () => calls >= 2 });
  assert.deepEqual(items.map(i => i.status), ['no', 'no', 'unknown', 'unknown', 'unknown']);
});

test('CSV: номер остаётся текстом, формулы обезврежены', () => {
  const csv = toCsv([{ phone: '+79991234567', input: '', status: 'yes', note: '' }, { phone: null, input: '=1+1', status: 'invalid', note: 'a"b' }]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"=""+79991234567""";"есть"'));
  assert.ok(csv.includes(`"'=1+1";"неверный номер";"a""b"`));
});

async function withApp(wa, fn) {
  const server = createApp(wa, { pause: async () => {} });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const check = text => fetch(base + '/api/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  try { await fn({ base, check, port: server.address().port }); } finally { server.close(); server.closeAllConnections(); }
}
const online = { state: { connection: 'open' }, lookup: async p => (p.endsWith('1') ? 'yes' : 'no') };

test('сервер: проверка списка', () => withApp(online, async ({ base, check }) => {
  assert.equal((await check('+79990000001\n+79990000002\nабв')).status, 200);
  let state;
  do { state = await (await fetch(base + '/api/state')).json(); } while (state.running);
  assert.deepEqual(state.items.map(i => i.status), ['yes', 'no', 'invalid']);
}));
test('сервер: больше 100, пусто, без входа - отказ', async () => {
  await withApp(online, async ({ check }) => {
    const many = Array.from({ length: 101 }, (_, i) => `+7999${String(i).padStart(7, '0')}`).join('\n');
    const res = await check(many);
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /101/);
    assert.equal((await check(' \n')).status, 400);
  });
  await withApp({ state: { connection: 'qr' } }, async ({ check }) => assert.equal((await check('+79990000001')).status, 400));
});
test('сервер: чужой Host и не-JSON отклоняются', () => withApp(online, async ({ base, port }) => {
  const status = await new Promise(r => http.get({ port, host: '127.0.0.1', path: '/api/state', headers: { Host: 'evil.com' } }, res => { res.resume(); r(res.statusCode); }));
  assert.equal(status, 403);
  assert.equal((await fetch(base + '/api/logout', { method: 'POST', body: 'x' })).status, 415);
}));
