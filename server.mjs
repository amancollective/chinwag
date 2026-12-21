// Runs Chinwag.
//   /app/          the app: pick a situation, talk, and see what to fix
// Settings:
//   PORT, HOST              where to listen (default 127.0.0.1:8080; set HOST=0.0.0.0 on a server)
//   CHINWAG_PASSWORD        your password (needed when not on your own computer)
//   CHINWAG_AI_KEY          your Claude or OpenAI API key for the conversation (or enter it in Settings)
//   CHINWAG_AI_PROVIDER     anthropic (default) or openai
//   CHINWAG_AI_MODEL        a model name, if you want a different one from the default
//   CHINWAG_OPENAI_KEY      an OpenAI key for listening and a spoken voice, if you want them
//   CHINWAG_DATA_DIR        where everything is kept (default ./data)
//   CHINWAG_TRUST_PROXY     set to 1 behind a proxy such as Render's
//   CHINWAG_SECRET          signs sign-in cookies (made and kept in the data folder if not set)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, InputError } from './src/store.js';
import { tutorTurn, transcribe, speak, AiError, AUDIO_TYPES, MAX_AUDIO } from './src/ai.js';
import { LANGUAGES } from './src/tutor.js';
import { appState, handle } from './src/api.js';
import { sameText, loadSecret, sessions, readCookie, sessionCookie, limiter, COOKIE } from './src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const CSP = "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const LOOPBACK = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

export function staticFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.endsWith('/')) rel += 'index.html';
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || !['app', 'shared', 'fonts', 'logo.svg', 'favicon.svg', 'index.html', 'docs.css', 'example.png', 'icon.png', 'manifest.webmanifest'].includes(parts[0])) return null;
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return null;
  const file = path.join(SITE, ...parts);
  return file.startsWith(SITE + path.sep) ? file : null;
}

export function createServer({ env = process.env, dataDir, log = console.log, now = () => Date.now(), fetch: doFetch = fetch } = {}) {
  const dir = dataDir ?? env.CHINWAG_DATA_DIR ?? path.join(here, 'data');
  const store = new Store(dir, { now });
  const password = env.CHINWAG_PASSWORD || '';
  const trustProxy = env.CHINWAG_TRUST_PROXY === '1';
  const auth = sessions(loadSecret(env, dir), { now });
  const version = crypto.createHash('sha256').update(password).digest('hex').slice(0, 12);
  const loginLimit = limiter({ max: 10, windowMs: 15 * 60e3, now });
  const base = env.CHINWAG_AI_BASE || undefined;
  const ai = () => { const s = store.settings.ai; return { provider: env.CHINWAG_AI_PROVIDER || s.provider, model: env.CHINWAG_AI_MODEL || s.model, key: env.CHINWAG_AI_KEY || s.key, fetch: doFetch, apiBase: base }; };
  // Listening and speaking use OpenAI: its own key, or the conversation key when that's an OpenAI one.
  const openai = () => { const a = ai(); return { key: env.CHINWAG_OPENAI_KEY || store.settings.openaiKey || (a.provider === 'openai' ? a.key : ''), fetch: doFetch, apiBase: base }; };

  const send = (res, status, data, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(JSON.stringify(data));
  };
  const redirect = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
  const remoteOf = (req) => (trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress);
  const signedIn = (req) => {
    const s = auth.read(readCookie(req.headers.cookie, COOKIE));
    if (s?.who === 'owner' && password && s.version === version) return true;
    return !password && LOOPBACK(remoteOf(req)) && !(req.headers['x-forwarded-for'] && !trustProxy);
  };
  async function readBody(req, max = 200000) {
    const chunks = [];
    let total = 0;
    for await (const c of req) { total += c.length; if (total > max) throw new InputError(max >= MAX_AUDIO ? 'That recording is too long. Keep a turn under a minute or two.' : 'That\'s too big.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  async function readJson(req) {
    const b = await readBody(req);
    try { return JSON.parse(b.toString('utf8') || '{}'); } catch { throw new InputError("The request isn't valid JSON."); }
  }
  const state = () => appState(store, { aiKey: env.CHINWAG_AI_KEY || undefined, aiKeyFromServer: Boolean(env.CHINWAG_AI_KEY), aiProvider: env.CHINWAG_AI_PROVIDER || undefined, openaiKey: openai().key, passwordSet: Boolean(password) });
  const guard = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof AiError) throw new InputError(e.message); throw e; } };

  async function routes(req, res, url) {
    const method = req.method;
    const route = url.pathname.replace(/\/+$/, '');
    let m;
    if (route === '/api/login' && method === 'POST') {
      if (req.headers['x-chinwag'] !== '1') return send(res, 403, { error: 'Sign in from the app.' });
      if (!loginLimit.take(remoteOf(req))) return send(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' });
      const b = await readJson(req);
      if (!password || !sameText(String(b.password ?? ''), password)) return send(res, 401, { error: password ? 'That password isn\'t right.' : 'Set CHINWAG_PASSWORD to sign in from another device.' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(auth.make('owner', version), { secure: trustProxy || req.socket.encrypted, days: 60 }) });
    }
    if (route === '/api/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', {}) });
    if (!signedIn(req)) return send(res, 401, { error: 'Please sign in.', passwordSet: Boolean(password) });
    if (method !== 'GET' && req.headers['x-chinwag'] !== '1') return send(res, 403, { error: 'Changes must come from the app.' });

    if (route === '/api/state' && method === 'GET') return send(res, 200, state());
    if (route === '/api/sessions' && method === 'POST') {
      const b = await readJson(req);
      const draft = { lang: LANGUAGES[b.lang] ? b.lang : store.settings.lang, level: b.level ?? store.settings.level, scenario: b.scenario, turns: [] };
      if (!draft.scenario) throw new InputError('Choose a situation to practise.');
      const opener = await guard(() => tutorTurn(ai(), draft, store.settings.native));
      const s = store.start(draft, opener);
      return send(res, 201, { ...state(), id: s.id });
    }
    if ((m = route.match(/^\/api\/sessions\/([a-f0-9]{12})\/say$/)) && method === 'POST') {
      const s = store.get(m[1]);
      const b = await readJson(req);
      const said = String(b.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
      if (!said) throw new InputError('Say something first, or type it.');
      const answer = await guard(() => tutorTurn(ai(), s, store.settings.native, said));
      store.addTurn(s.id, said, answer, { heard: b.heard });
      return send(res, 200, state());
    }
    if (route === '/api/transcribe' && method === 'POST') {
      const type = AUDIO_TYPES[path.extname(String(req.headers['x-filename'] ?? '')).toLowerCase()];
      if (!type) throw new InputError('That recording isn\'t in a format Chinwag can read.');
      const data = await readBody(req, MAX_AUDIO);
      const lang = LANGUAGES[url.searchParams.get('lang')] ? url.searchParams.get('lang') : store.settings.lang;
      const text = await guard(() => transcribe(openai(), { data, type, name: `speech${path.extname(String(req.headers['x-filename']))}` }, lang));
      return send(res, 200, { text });
    }
    if (route === '/api/speak' && method === 'POST') {
      const b = await readJson(req);
      const text = String(b.text ?? '').trim().slice(0, 800);
      if (!text) throw new InputError('There\'s nothing to say.');
      const audio = await guard(() => speak(openai(), text));
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return res.end(audio);
    }
    const r = handle(store, method, route, method === 'GET' || method === 'DELETE' ? {} : await readJson(req));
    if (r) return send(res, r.status, { ...state(), ...r.data });
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname.startsWith('/api/')) return await routes(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/app') return redirect(res, '/app/');
      const file = staticFile(url.pathname);
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found.'); }
      const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(self)' };
      if (file.endsWith('.html')) headers['Content-Security-Policy'] = CSP;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      const status = e instanceof InputError ? 400 : 500;
      if (status === 500) log(e);
      if (res.headersSent) return res.end();
      send(res, status, { error: status === 500 ? 'Something went wrong.' : e.message });
    }
  });
  Object.assign(server, { store, password });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  let server;
  try { server = createServer(); } catch (e) { console.error(e.message); process.exit(1); }
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`Chinwag is running at http://localhost:${port}/app/`);
    if (!server.password) console.log('  No CHINWAG_PASSWORD set, so it only works from this computer.');
  });
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}
