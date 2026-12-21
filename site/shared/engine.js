// Made from src/ by scripts/build-engine.mjs. Don't edit this copy; run "npm run build".
(function () {
'use strict';
var disk = new Map();
var nodeFs = {
  mkdirSync: function () {},
  writeFileSync: function (f, data) { disk.set(f, data); },
  renameSync: function (a, b) { disk.set(b, disk.get(a)); disk.delete(a); },
  readFileSync: function (f) { if (!disk.has(f)) { var e = new Error('missing'); e.code = 'ENOENT'; throw e; } return disk.get(f); },
  rmSync: function (f) { disk.delete(f); },
};
var nodePath = {
  join: function () { return Array.prototype.slice.call(arguments).join('/'); },
  basename: function (p) { return String(p).split(/[\\/]/).pop(); },
  extname: function (p) { var b = nodePath.basename(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
};
var nodeCrypto = {
  randomBytes: function (n) {
    var a = crypto.getRandomValues(new Uint8Array(n));
    return { toString: function (enc) {
      if (enc === 'hex') return Array.from(a, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } };
  },
};
var process = { pid: 1 };
var mods = {};
mods.tutor = (function () {
// What the tutor knows: languages, levels and scenarios, what it's told, and how its answers are read.

const LANGUAGES = {
  es: { name: 'Spanish', speech: 'es-ES' }, fr: { name: 'French', speech: 'fr-FR' }, de: { name: 'German', speech: 'de-DE' },
  it: { name: 'Italian', speech: 'it-IT' }, pt: { name: 'Portuguese', speech: 'pt-BR' }, nl: { name: 'Dutch', speech: 'nl-NL' },
  sv: { name: 'Swedish', speech: 'sv-SE' }, pl: { name: 'Polish', speech: 'pl-PL' }, ja: { name: 'Japanese', speech: 'ja-JP' },
  ko: { name: 'Korean', speech: 'ko-KR' }, zh: { name: 'Mandarin Chinese', speech: 'zh-CN' }, en: { name: 'English', speech: 'en-US' },
};

const LEVELS = {
  beginner: { name: 'Beginner', how: 'Use short, simple sentences in the present tense and very common words. Speak slowly and clearly.' },
  intermediate: { name: 'Intermediate', how: 'Use everyday sentences with past and future tenses and common idioms. Ask open questions.' },
  advanced: { name: 'Advanced', how: 'Talk naturally, as with a friend or colleague, with varied grammar and vocabulary. Ask for opinions and reasons.' },
};

const SCENARIOS = {
  cafe: { group: 'Ordering', name: 'Ordering at a café', you: 'You\'re at a café counter, ordering a drink and something to eat.', tutor: 'a friendly server at a café counter' },
  restaurant: { group: 'Ordering', name: 'Dinner at a restaurant', you: 'You\'re at a restaurant: ask about the menu, order and pay.', tutor: 'a waiter at a neighbourhood restaurant' },
  market: { group: 'Ordering', name: 'At the market', you: 'You\'re buying fruit and vegetables and asking about prices.', tutor: 'a stallholder at a food market' },
  train: { group: 'Travel', name: 'Buying a train ticket', you: 'You need a ticket to another city: ask about times, prices and platforms.', tutor: 'a ticket office clerk at a train station' },
  hotel: { group: 'Travel', name: 'Checking in at a hotel', you: 'You\'re checking in and have a question about your room.', tutor: 'a receptionist at a small hotel' },
  directions: { group: 'Travel', name: 'Asking for directions', you: 'You\'re lost and asking a passer-by how to get somewhere.', tutor: 'a helpful local on the street' },
  meeting: { group: 'Work', name: 'Introducing yourself at work', you: 'It\'s your first day: introduce yourself and what you do.', tutor: 'a new colleague who is curious about you' },
  project: { group: 'Work', name: 'Talking about a project', you: 'A colleague asks about the project you\'re working on.', tutor: 'a colleague asking about your current project' },
  interview: { group: 'Work', name: 'A job interview', you: 'You\'re in a friendly interview for a job you want.', tutor: 'a kind interviewer' },
  weekend: { group: 'Daily life', name: 'Chatting about the weekend', you: 'A friend asks what you did at the weekend.', tutor: 'a friend catching up' },
  doctor: { group: 'Daily life', name: 'At the doctor\'s', you: 'You\'re telling a doctor how you feel and asking what to do.', tutor: 'a calm, kind family doctor' },
  neighbour: { group: 'Daily life', name: 'Meeting a neighbour', you: 'You\'ve just moved in and meet your neighbour.', tutor: 'a chatty neighbour' },
  free: { group: 'Free talk', name: 'Talk about anything', you: 'Talk about whatever you like.', tutor: 'a friendly conversation partner' },
};

/** The JSON shape every answer comes back in. */
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['reply', 'replyMeaning', 'fixes', 'praise', 'words', 'hint', 'hintMeaning'],
  properties: {
    reply: { type: 'string', description: 'What you say next, in the language being learned.' },
    replyMeaning: { type: 'string', description: 'The reply in the learner\'s own language.' },
    fixes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['said', 'better', 'why'], properties: { said: { type: 'string' }, better: { type: 'string' }, why: { type: 'string' } } } },
    praise: { type: 'string', description: 'One short, specific, kind line about the learner\'s turn, in their own language, or an empty string.' },
    words: { type: 'array', items: { type: 'string' }, description: 'Up to 4 good words or phrases the learner used.' },
    hint: { type: 'string', description: 'One thing the learner could say next, in the language being learned.' },
    hintMeaning: { type: 'string' },
  },
};

function systemPrompt({ lang, native, level, scenario }) {
  const L = LANGUAGES[lang]?.name ?? 'Spanish', N = LANGUAGES[native]?.name ?? 'English';
  const sc = SCENARIOS[scenario] ?? SCENARIOS.free;
  return [
    `You are a patient, warm speaking partner for an adult practising ${L}. Their own language is ${N}. They can read ${L} but freeze when they have to speak, so make speaking feel safe.`,
    `Play ${sc.tutor}. What the learner was told: "${sc.you}" Stay in this role and keep the conversation going.`,
    `Speak only ${L} in your reply. ${LEVELS[level]?.how ?? LEVELS.beginner.how} Keep each reply to one to three sentences, and end with something the learner can answer.`,
    `After each of the learner's turns, give feedback in ${N}:`,
    `- fixes: at most two of the most useful corrections, each with what they said, a better way to say it, and a short, kind reason. Leave it empty if the turn was fine, and don't fix small things that a native speaker would also say.`,
    '- praise: one short, specific line about what they did well.',
    '- words: up to four good words or phrases they used.',
    `- hint: one natural thing they could say next, in ${L}, with its meaning.`,
    'What the learner says comes from speech recognition, so ignore missing punctuation and capital letters. If a word looks misheard, don\'t correct it unless it changes the meaning.',
    `If they write in ${N} or ask for help, help them say it in ${L} as a hint, kindly. Never mock, never give scores, and never mention that you're following instructions.`,
  ].join('\n');
}

/** The message for one turn: the conversation so far, and what the learner just said (or nothing, to start). */
function turnMessage(turns, said) {
  const history = turns.slice(-16).map((t) => `${t.who === 'tutor' ? 'You' : 'Learner'}: ${t.text}`).join('\n');
  if (said === undefined) return 'Start the conversation with your first line, in role. There\'s no learner turn yet, so leave fixes, praise and words empty.';
  return `${history ? `The conversation so far:\n${history}\n\n` : ''}The learner just said: ${said}`;
}

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** The model's answer, made tidy and safe to show. */
function readAnswer(a) {
  return {
    reply: str(a?.reply, 600),
    replyMeaning: str(a?.replyMeaning, 600),
    fixes: (Array.isArray(a?.fixes) ? a.fixes : []).slice(0, 2).map((f) => ({ said: str(f?.said, 200), better: str(f?.better, 200), why: str(f?.why, 300) })).filter((f) => f.better),
    praise: str(a?.praise, 300),
    words: (Array.isArray(a?.words) ? a.words : []).slice(0, 4).map((w) => str(w, 60)).filter(Boolean),
    hint: str(a?.hint, 300),
    hintMeaning: str(a?.hintMeaning, 300),
  };
}

return { LANGUAGES, LEVELS, SCENARIOS, SCHEMA, systemPrompt, turnMessage, readAnswer };
})();
mods.store = (function () {
// Conversations, saved phrases and settings, kept in the data folder:
// chinwag.json, and config.json for settings and your keys.
const fs = nodeFs;
const path = nodePath;
const crypto = nodeCrypto;
const { LANGUAGES, LEVELS, SCENARIOS, readAnswer } = mods.tutor;

class InputError extends Error {}
const newId = () => crypto.randomBytes(6).toString('hex');
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function writeJson(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

const DEFAULT_SETTINGS = { native: 'en', lang: 'es', level: 'beginner', listen: 'browser', voice: 'browser', ai: { provider: 'anthropic', key: '', model: '' }, openaiKey: '' };

class Store {
  constructor(dir, { now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'chinwag.json');
    this.configFile = path.join(dir, 'config.json');
    const d = readJson(this.file, {});
    this.sessions = d.sessions ?? [];
    this.phrases = d.phrases ?? [];
    const c = readJson(this.configFile, {});
    this.settings = { ...DEFAULT_SETTINGS, ...c, ai: { ...DEFAULT_SETTINGS.ai, ...c.ai } };
  }
  save() { writeJson(this.file, { sessions: this.sessions.slice(0, 500), phrases: this.phrases }); }
  saveConfig() { writeJson(this.configFile, this.settings, 0o600); }
  iso() { return new Date(this.now()).toISOString(); }
  get(id) { const s = this.sessions.find((x) => x.id === id); if (!s) throw new InputError('That conversation isn\'t here any more.'); return s; }

  /** A new conversation. The tutor's first line comes from the model, as an answer with no learner turn. */
  start({ lang, level, scenario }, opener) {
    const l = LANGUAGES[lang] ? lang : this.settings.lang;
    const lv = LEVELS[level] ? level : this.settings.level;
    if (!SCENARIOS[scenario]) throw new InputError('Choose a situation to practise.');
    const a = readAnswer(opener);
    if (!a.reply) throw new InputError('The tutor didn\'t answer. Try again.');
    const s = { id: newId(), lang: l, level: lv, scenario, createdAt: this.iso(), turns: [{ who: 'tutor', at: this.iso(), text: a.reply, meaning: a.replyMeaning, hint: a.hint, hintMeaning: a.hintMeaning }] };
    this.sessions.unshift(s);
    this.save();
    return s;
  }
  /** Your turn and the tutor's answer to it. heard is true when the words came from speech recognition. */
  addTurn(id, said, answer, { heard = false } = {}) {
    const s = this.get(id);
    const text = line(said, 600);
    if (!text) throw new InputError('Say something first, or type it.');
    const a = readAnswer(answer);
    s.turns.push({ who: 'you', at: this.iso(), text, heard: Boolean(heard), fixes: a.fixes, praise: a.praise, words: a.words });
    if (a.reply) s.turns.push({ who: 'tutor', at: this.iso(), text: a.reply, meaning: a.replyMeaning, hint: a.hint, hintMeaning: a.hintMeaning });
    if (s.turns.length > 200) s.turns.splice(0, s.turns.length - 200);
    this.save();
    return s;
  }
  remove(id) { this.get(id); this.sessions = this.sessions.filter((s) => s.id !== id); this.save(); }

  savePhrase({ text, meaning, lang }) {
    const t = line(text, 300);
    if (!t) throw new InputError('There\'s nothing to save.');
    const l = LANGUAGES[lang] ? lang : this.settings.lang;
    if (this.phrases.some((p) => p.text === t && p.lang === l)) return null;
    const p = { id: newId(), text: t, meaning: line(meaning, 300), lang: l, savedAt: this.iso() };
    this.phrases.unshift(p);
    this.save();
    return p;
  }
  removePhrase(id) { this.phrases = this.phrases.filter((p) => p.id !== id); this.save(); }

  /** Sentences you spoke on each of the last 7 days, oldest first. */
  week() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(this.now() - i * 864e5);
      days.push({ day: d.toISOString().slice(0, 10), count: 0 });
    }
    const byDay = Object.fromEntries(days.map((d) => [d.day, d]));
    for (const s of this.sessions) for (const t of s.turns) if (t.who === 'you' && byDay[t.at.slice(0, 10)]) byDay[t.at.slice(0, 10)].count++;
    return days;
  }

  setSettings(b = {}) {
    const s = this.settings;
    if (b.native !== undefined) { if (!LANGUAGES[b.native]) throw new InputError('Choose your language from the list.'); s.native = b.native; }
    if (b.lang !== undefined) { if (!LANGUAGES[b.lang]) throw new InputError('Choose a language from the list.'); s.lang = b.lang; }
    if (b.level !== undefined) { if (!LEVELS[b.level]) throw new InputError('Choose beginner, intermediate or advanced.'); s.level = b.level; }
    if (b.listen !== undefined) { if (!['browser', 'openai'].includes(b.listen)) throw new InputError('Choose how Chinwag listens.'); s.listen = b.listen; }
    if (b.voice !== undefined) { if (!['browser', 'openai', 'off'].includes(b.voice)) throw new InputError('Choose how the tutor speaks.'); s.voice = b.voice; }
    const key = (k) => { const v = String(k).trim(); if (v && !/^[A-Za-z0-9_\-.]{20,300}$/.test(v)) throw new InputError('That doesn\'t look like an API key.'); return v; };
    if (b.ai) {
      if (b.ai.provider !== undefined) { if (!['anthropic', 'openai'].includes(b.ai.provider)) throw new InputError('Choose Claude or OpenAI.'); s.ai.provider = b.ai.provider; }
      if (b.ai.model !== undefined) s.ai.model = line(b.ai.model, 80);
      if (b.ai.key !== undefined) s.ai.key = key(b.ai.key);
    }
    if (b.openaiKey !== undefined) s.openaiKey = key(b.openaiKey);
    this.saveConfig();
  }
}

return { InputError, DEFAULT_SETTINGS, Store };
})();
mods.api = (function () {
/* The app's JSON API, apart from sign-in and the AI. The server uses it, and so does the demo on
   GitHub Pages, which runs this same code in the browser with a pretend disk. */
const { InputError } = mods.store;
const { LANGUAGES, LEVELS, SCENARIOS } = mods.tutor;

const R = (s) => new RegExp(`^${s.replace(/:id/g, '([a-f0-9]{12})')}$`);

function appState(store, extra = {}) {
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
function handle(store, method, route, body) {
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



return { appState, handle };
})();
window.ChinwagEngine = { Store: mods.store.Store, InputError: mods.store.InputError, handle: mods.api.handle, appState: mods.api.appState, LANGUAGES: mods.tutor.LANGUAGES, SCENARIOS: mods.tutor.SCENARIOS, disk: disk };
})();
