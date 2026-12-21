// Conversations, saved phrases and settings, kept in the data folder:
// chinwag.json, and config.json for settings and your keys.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { LANGUAGES, LEVELS, SCENARIOS, readAnswer } from './tutor.js';

export class InputError extends Error {}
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

export const DEFAULT_SETTINGS = { native: 'en', lang: 'es', level: 'beginner', listen: 'browser', voice: 'browser', ai: { provider: 'anthropic', key: '', model: '' }, openaiKey: '' };

export class Store {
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
