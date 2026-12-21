import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { systemPrompt, turnMessage, readAnswer, SCENARIOS, LANGUAGES } from '../src/tutor.js';
import { Store } from '../src/store.js';

test('the tutor is told the language, the level, the role and to be kind', () => {
  const p = systemPrompt({ lang: 'fr', native: 'de', level: 'beginner', scenario: 'train' });
  assert.match(p, /practising French/);
  assert.match(p, /own language is German/);
  assert.match(p, /ticket office clerk/);
  assert.match(p, /short, simple sentences/);
  assert.match(p, /at most two/);
  assert.match(p, /Never mock, never give scores/);
  assert.ok(Object.values(SCENARIOS).every((s) => s.name && s.you && s.tutor && s.group));
  assert.ok(Object.values(LANGUAGES).every((l) => /^[a-z]{2}-[A-Z]{2}$/.test(l.speech)));
});

test('the conversation so far goes with each turn, and only the last 16 lines', () => {
  const turns = Array.from({ length: 20 }, (_, i) => ({ who: i % 2 ? 'you' : 'tutor', text: `line ${i}` }));
  const msg = turnMessage(turns, 'hola');
  assert.match(msg, /You: line 4\nLearner: line 5/);
  assert.ok(!/line 3\b/.test(msg));
  assert.match(msg, /The learner just said: hola$/);
  assert.match(turnMessage([], undefined), /Start the conversation/);
});

test('answers are tidied: two fixes at most, four words at most', () => {
  const a = readAnswer({ reply: '  Hola  ', fixes: [{ said: 'a', better: 'b', why: 'c' }, { said: 'd', better: 'e', why: 'f' }, { said: 'g', better: 'h', why: 'i' }, { said: 'x' }], words: ['1', '2', '3', '4', '5'] });
  assert.equal(a.reply, 'Hola');
  assert.equal(a.fixes.length, 2);
  assert.equal(a.words.length, 4);
  assert.equal(a.praise, '');
  assert.deepEqual(readAnswer(null).fixes, []);
});

test('the week counts the sentences you spoke each day', () => {
  let t = Date.UTC(2027, 2, 10, 12);
  const s = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'chinwag-s-')), { now: () => t });
  const c = s.start({ lang: 'es', level: 'beginner', scenario: 'cafe' }, { reply: 'Hola' });
  s.addTurn(c.id, 'hola', { reply: 'Bien' });
  t += 864e5;
  s.addTurn(c.id, 'adiós', { reply: 'Adiós' });
  s.addTurn(c.id, 'gracias', { reply: '' });
  const w = s.week();
  assert.equal(w.length, 7);
  assert.deepEqual(w.slice(-2).map((d) => d.count), [1, 2]);
  assert.equal(c.turns.length, 6, 'an empty reply adds no tutor line');
  assert.throws(() => s.start({ scenario: 'nowhere' }, { reply: 'x' }), /situation/);
  assert.equal(s.savePhrase({ text: 'Quiero un café', meaning: 'I want a coffee', lang: 'es' }).text, 'Quiero un café');
  assert.equal(s.savePhrase({ text: 'Quiero un café', lang: 'es' }), null, 'saved once');
});
