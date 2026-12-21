import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

export const KEY = 'sk-ant-test-0123456789abcdef';
export const OPENAI = 'sk-openai-test-0123456789abcdef';

/** A pretend AI service: Claude for the conversation, OpenAI for listening and speaking. */
export function fakeAi({ turn } = {}) {
  const calls = [];
  const fetch = async (url, opts) => {
    const u = new URL(url);
    const reply = (st, b) => ({ ok: st < 400, status: st, json: async () => b, arrayBuffer: async () => new TextEncoder().encode('MP3DATA').buffer });
    if (u.pathname === '/v1/messages') {
      const body = JSON.parse(opts.body);
      calls.push({ kind: 'turn', headers: opts.headers, body });
      if (opts.headers['x-api-key'] !== KEY) return reply(401, { error: { message: 'invalid x-api-key' } });
      const text = body.messages[0].content;
      const said = (text.match(/The learner just said: (.*)$/) ?? [])[1];
      const a = turn ? turn(said, body) : said === undefined
        ? { reply: 'Hola, ¿qué vas a tomar?', replyMeaning: 'Hi, what are you having?', fixes: [], praise: '', words: [], hint: 'Quiero un café con leche.', hintMeaning: 'I\'d like a latte.' }
        : { reply: '¡Perfecto! ¿Algo más?', replyMeaning: 'Perfect! Anything else?', fixes: [{ said: 'dos tostada', better: 'dos tostadas', why: 'More than one takes an s.' }], praise: 'Nicely done otherwise.', words: ['café con leche'], hint: 'No, gracias. ¿Cuánto es?', hintMeaning: 'No, thanks. How much is it?' };
      return reply(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(a) }] });
    }
    if (opts.headers.Authorization !== `Bearer ${OPENAI}`) return reply(401, { error: { message: 'Incorrect API key provided' } });
    if (u.pathname === '/v1/audio/transcriptions') {
      const form = opts.body;
      calls.push({ kind: 'transcribe', model: form.get('model'), language: form.get('language'), size: (await form.get('file').arrayBuffer()).byteLength });
      return reply(200, { text: 'quiero un café con leche y dos tostada' });
    }
    if (u.pathname === '/v1/audio/speech') { calls.push({ kind: 'speak', body: JSON.parse(opts.body) }); return reply(200, {}); }
    return reply(404, { error: { message: 'Unknown' } });
  };
  return { fetch, calls };
}

export async function start({ env = {}, fetch, now } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chinwag-'));
  const server = createServer({ env, dataDir, log: () => {}, fetch, now });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(method, url, body, headers = {}) {
    const res = await globalThis.fetch(base + url, {
      method, redirect: 'manual',
      headers: { 'X-Chinwag': '1', ...(body !== undefined ? { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  const close = () => new Promise((r) => { server.close(r); server.closeAllConnections(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  return { server, base, api, dataDir, close };
}
