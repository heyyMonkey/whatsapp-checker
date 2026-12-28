import { rm } from 'node:fs/promises';
import makeWASocket, { Browsers, DisconnectReason, useMultiFileAuthState } from 'baileys';
import P from 'pino';
import QRCode from 'qrcode';
import { classifyReply } from './checker.js';

const FATAL = {
  [DisconnectReason.connectionReplaced]: 'Сессия открыта в другом месте. Закрой вторую копию программы и перезапусти эту.',
  [DisconnectReason.forbidden]: 'WhatsApp отказал в доступе. Возможно, аккаунт заблокирован: проверь его на телефоне.',
  [DisconnectReason.multideviceMismatch]: 'WhatsApp отклонил эту сессию. Нажми «Отключить» и войди заново.'
};

export class WhatsApp {
  state = { connection: 'connecting', qr: null, account: null, message: '' };
  #sock = null;
  #authDir;
  #retries = 0;
  #timer = null;

  constructor(authDir) {
    this.#authDir = authDir;
  }

  async start() {
    clearTimeout(this.#timer);
    this.state = { connection: 'connecting', qr: null, account: null, message: this.state.message };
    const { state: auth, saveCreds } = await useMultiFileAuthState(this.#authDir);
    const sock = makeWASocket({
      auth,
      browser: Browsers.windows('Chrome'),
      logger: P({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false
    });
    this.#sock = sock;
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', update => {
      if (sock !== this.#sock) return;
      this.#onUpdate(update).catch(error => this.#fail(error));
    });
  }

  async #onUpdate({ connection, lastDisconnect, qr }) {
    if (qr) {
      const image = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
      this.state = { connection: 'qr', qr: image, account: null, message: '' };
    }
    if (connection === 'open') {
      this.#retries = 0;
      const id = this.#sock.user?.id?.split(/[:@]/)[0];
      this.state = { connection: 'open', qr: null, account: id ? '+' + id : null, message: '' };
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      this.#sock = null;
      if (code === DisconnectReason.loggedOut) return this.#reset();
      if (FATAL[code]) {
        this.state = { connection: 'error', qr: null, account: null, message: FATAL[code] };
        return;
      }
      if (code === DisconnectReason.restartRequired) return this.start(); // обычный шаг сразу после QR
      this.#retryLater(`Нет связи с WhatsApp (код ${code ?? 'неизвестен'}), пробую снова`);
    }
  }

  #retryLater(message) {
    this.state = { connection: 'connecting', qr: null, account: null, message };
    const delay = Math.min(60_000, 2_000 * 2 ** this.#retries++);
    this.#timer = setTimeout(() => this.start().catch(error => this.#fail(error)), delay);
  }

  #fail(error) {
    this.state = { connection: 'error', qr: null, account: null, message: error.message };
  }

  async #reset() {
    await rm(this.#authDir, { recursive: true, force: true });
    this.#retries = 0;
    this.state.message = '';
    await this.start();
  }

  async lookup(phone) {
    if (this.state.connection !== 'open') throw new Error('Нет связи с WhatsApp');
    // Не sock.onWhatsApp(): она выдаёт одинаковый пустой список и для «нет», и для ошибки.
    const reply = await this.#sock.query({
      tag: 'iq',
      attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'usync' },
      content: [{
        tag: 'usync',
        attrs: {
          context: 'interactive', mode: 'query', sid: this.#sock.generateMessageTag(),
          last: 'true', index: '0'
        },
        content: [
          { tag: 'query', attrs: {}, content: [{ tag: 'contact', attrs: {} }] },
          { tag: 'list', attrs: {}, content: [
            { tag: 'user', attrs: {}, content: [{ tag: 'contact', attrs: {}, content: phone }] }
          ] }
        ]
      }]
    }, 20_000);
    return classifyReply(reply);
  }

  async logout() {
    clearTimeout(this.#timer);
    const sock = this.#sock;
    this.#sock = null; // события старого подключения больше не слушаем
    try {
      if (this.state.connection === 'open') await sock.logout();
      else await sock?.end(undefined);
    } finally {
      await this.#reset();
    }
  }
}
