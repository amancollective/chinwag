/* The app's JSON API, apart from sign-in and the AI. The server uses it, and so does the demo on
   GitHub Pages, which runs this same code in the browser with a pretend disk. */
import { InputError } from './store.js';
import { LANGUAGES, LEVELS, SCENARIOS } from './tutor.js';

const R = (s) => new RegExp(`^${s.replace(/:id/g, '([a-f0-9]{12})')}$`);

export function appState(store, extra = {}) {
  const s = store.settings;
  const ai = extra.aiKey ?? s.ai.key, oa = extra.openaiKey ?? (s.openaiKey || (s.ai.provider === 'openai' ? s.ai.key : ''));
  return {
    sessions: store.sessions.slice(0, 100),
    phrases: store.phrases,
    week: store.week(),
    languages: LANGUAGES, levels: Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, v.name])), scenarios: SCENARIOS,
    settings: { native: s.native, lang: s.lang, level: s.level, listen: s.listen, voice: s.voice, ai: { provider: extra.aiProvider ?? s.ai.provider, model: s.ai.model, hasKey: Boolean(ai), keyFromServer: Boolean(extra.aiKeyFromServer) }, hasOpenAi: Boolean(oa) },
    setup: { passwordSet: Boolean(extra.passwordSet), demo: Boolean(extra.demo) },
  };
}

/** Runs one API call. Returns { status, data }, or null if no route matches. */
export function handle(store, method, route, body) {
  let m;
  const is = (verb, pattern) => method === verb && (m = route.match(R(pattern)));
  const ok = (status = 200, data = {}) => ({ status, data });
  const b = body ?? {};
  if (is('PUT', '/api/settings')) { store.setSettings(b); return ok(); }
  if (is('DELETE', '/api/sessions/:id')) { store.remove(m[1]); return ok(); }
  if (is('POST', '/api/phrases')) { const p = store.savePhrase(b); return ok(201, { saved: Boolean(p) }); }
  if (is('DELETE', '/api/phrases/:id')) { store.removePhrase(m[1]); return ok(); }
  return null;
}

export { InputError };
