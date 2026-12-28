import { rm } from 'node:fs/promises';
import makeWASocket, { Browsers, DisconnectReason, useMultiFileAuthState } from 'baileys';
import P from 'pino';
import QRCode from 'qrcode';
import { classifyReply } from './checker.js';

const FATAL = {
  [DisconnectReason.connectionReplaced]: 'This session is open somewhere else. Close the other copy of the app and restart this one.',
  [DisconnectReason.forbidden]: 'WhatsApp refused access. The account may be banned: check it on your phone.',
  [DisconnectReason.multideviceMismatch]: 'WhatsApp rejected this session. Press "Disconnect" and log in again.'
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
      if (code === DisconnectReason.restartRequired) return this.start(); // a normal step right after the QR scan
      this.#retryLater(`No connection to WhatsApp (code ${code ?? 'unknown'}), retrying`);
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
    if (this.state.connection !== 'open') throw new Error('No connection to WhatsApp');
    // Not sock.onWhatsApp(): it returns the same empty list for both "no" and an error.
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
    this.#sock = null; // stop listening to the old connection
    try {
      if (this.state.connection === 'open') await sock.logout();
      else await sock?.end(undefined);
    } finally {
      await this.#reset();
    }
  }
}
