import test from 'node:test';
import assert from 'node:assert/strict';
import { start, fakeAi, KEY, OPENAI } from './helpers.js';
import { staticFile } from '../server.mjs';

test('without a password, only this computer can use it', async () => {
  const s = await start();
  try {
    assert.equal((await s.api('GET', '/api/state')).status, 200);
    assert.equal((await s.api('GET', '/api/state', undefined, { 'X-Forwarded-For': '203.0.113.9' })).status, 401);
    assert.equal((await s.api('PUT', '/api/settings', {}, { 'X-Chinwag': '' })).status, 403);
  } finally { await s.close(); }
});

test('with a password, you sign in first', async () => {
  const s = await start({ env: { CHINWAG_PASSWORD: 'a long password' } });
  try {
    assert.equal((await s.api('GET', '/api/state')).status, 401);
    assert.equal((await s.api('POST', '/api/login', { password: 'a long password' })).status, 200);
    assert.equal((await s.api('GET', '/api/state')).status, 200);
  } finally { await s.close(); }
});

test('a conversation: the tutor starts, you answer, you get a gentle fix and a hint', async () => {
  const ai = fakeAi();
  const s = await start({ env: { CHINWAG_AI_KEY: KEY }, fetch: ai.fetch });
  try {
    const r = await s.api('POST', '/api/sessions', { lang: 'es', level: 'beginner', scenario: 'cafe' });
    assert.equal(r.status, 201);
    let c = r.data.sessions[0];
    assert.equal(c.turns[0].text, 'Hola, ¿qué vas a tomar?');
    assert.equal(c.turns[0].hint, 'Quiero un café con leche.');
    const req = ai.calls[0];
    assert.equal(req.body.model, 'claude-opus-5-5');
    assert.equal(req.body.output_config.effort, 'low');
    assert.match(req.body.system, /practising Spanish/);
    const t = await s.api('POST', `/api/sessions/${c.id}/say`, { text: 'Quiero un café con leche y dos tostada', heard: true });
    c = t.data.sessions[0];
    assert.equal(c.turns.length, 3);
    assert.deepEqual(c.turns[1].fixes, [{ said: 'dos tostada', better: 'dos tostadas', why: 'More than one takes an s.' }]);
    assert.equal(c.turns[1].heard, true);
    assert.equal(c.turns[2].text, '¡Perfecto! ¿Algo más?');
    assert.match(ai.calls[1].body.messages[0].content, /You: Hola, ¿qué vas a tomar\?\n\nThe learner just said: Quiero un café/);
    assert.equal(t.data.week.at(-1).count, 1);
    assert.equal(JSON.stringify(t.data).includes(KEY), false, 'the key never goes to the browser');
    const p = await s.api('POST', '/api/phrases', { text: 'dos tostadas', meaning: 'two pieces of toast', lang: 'es' });
    assert.equal(p.data.phrases.length, 1);
    assert.equal((await s.api('POST', `/api/sessions/${c.id}/say`, { text: '   ' })).status, 400);
    assert.equal((await s.api('DELETE', `/api/sessions/${c.id}`)).data.sessions.length, 0);
  } finally { await s.close(); }
});

test('listening and a spoken voice use an OpenAI key, and say so when there is none', async () => {
  const ai = fakeAi();
  const s = await start({ env: { CHINWAG_AI_KEY: KEY }, fetch: ai.fetch });
  try {
    const audio = Buffer.from('fake webm audio');
    const none = await s.api('POST', '/api/transcribe?lang=es', audio, { 'X-Filename': 'turn.webm' });
    assert.match(none.data.error, /needs an OpenAI key/);
    await s.api('PUT', '/api/settings', { openaiKey: OPENAI, listen: 'openai', voice: 'openai' });
    const st = await s.api('GET', '/api/state');
    assert.equal(st.data.settings.hasOpenAi, true);
    assert.equal(JSON.stringify(st.data).includes(OPENAI), false);
    const heard = await s.api('POST', '/api/transcribe?lang=es', audio, { 'X-Filename': 'turn.webm' });
    assert.equal(heard.data.text, 'quiero un café con leche y dos tostada');
    assert.deepEqual(ai.calls.at(-1), { kind: 'transcribe', model: 'gpt-4o-mini-transcribe', language: 'es', size: audio.length });
    const voice = await s.api('POST', '/api/speak', { text: 'Hola' });
    assert.equal(voice.headers.get('content-type'), 'audio/mpeg');
    assert.equal(voice.data.toString(), 'MP3DATA');
    assert.equal(ai.calls.at(-1).body.input, 'Hola');
    assert.equal((await s.api('POST', '/api/transcribe', audio, { 'X-Filename': 'turn.exe' })).status, 400);
  } finally { await s.close(); }
});

test('settings are checked, and missing keys are explained', async () => {
  const s = await start({ fetch: fakeAi().fetch });
  try {
    assert.match((await s.api('POST', '/api/sessions', { scenario: 'cafe' })).data.error, /Add an API key/);
    assert.equal((await s.api('PUT', '/api/settings', { lang: 'xx' })).status, 400);
    assert.equal((await s.api('PUT', '/api/settings', { level: 'expert' })).status, 400);
    assert.equal((await s.api('PUT', '/api/settings', { ai: { key: 'nope' } })).status, 400);
    assert.equal((await s.api('POST', '/api/sessions', { scenario: '' })).status, 400);
  } finally { await s.close(); }
});

test('only the site folder is served', () => {
  assert.ok(staticFile('/app/'));
  assert.equal(staticFile('/../server.mjs'), null);
  assert.equal(staticFile('/data/config.json'), null);
});
