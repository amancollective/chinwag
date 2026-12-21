// Talks to the AI services with your own keys: Claude or OpenAI for the conversation, and,
// if you choose, OpenAI for listening (speech to text) and speaking (text to speech).
import { SCHEMA, systemPrompt, turnMessage } from './tutor.js';

export class AiError extends Error {}
export const AUDIO_TYPES = { '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.mp4': 'audio/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
export const MAX_AUDIO = 10 * 1048576;

async function call(doFetch, url, opts, what) {
  let res;
  try { res = await doFetch(url, opts); } catch (e) { throw new AiError(`Chinwag couldn't reach ${what}: ${e.message}`); }
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json())?.error?.message ?? ''; } catch { /* not JSON */ }
    throw new AiError(msg || `${what} answered ${res.status}.`);
  }
  return res;
}

/** The tutor's next turn. session: { lang, level, scenario, turns }. said: what you said, or undefined to start. */
export async function tutorTurn({ provider, key, model, fetch: doFetch = fetch, apiBase }, session, native, said) {
  if (!key) throw new AiError('Add an API key in Settings first. Chinwag uses your own Claude or OpenAI key.');
  const system = systemPrompt({ lang: session.lang, native, level: session.level, scenario: session.scenario });
  const text = turnMessage(session.turns ?? [], said);
  try {
    if (provider === 'openai') {
      const res = await call(doFetch, `${apiBase ?? 'https://api.openai.com'}/v1/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: model || 'gpt-4.1-mini', messages: [{ role: 'system', content: system }, { role: 'user', content: text }], response_format: { type: 'json_schema', json_schema: { name: 'turn', strict: true, schema: SCHEMA } } }) }, 'OpenAI');
      const d = await res.json();
      if (d.choices?.[0]?.message?.refusal) throw new AiError('The tutor couldn\'t answer that. Try saying it another way.');
      return JSON.parse(d.choices[0].message.content);
    }
    const m = model || 'claude-opus-5-5';
    const body = { model: m, max_tokens: 2000, system, messages: [{ role: 'user', content: text }], output_config: { format: { type: 'json_schema', schema: SCHEMA } } };
    const headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' };
    if (/^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(m)) body.output_config.effort = 'low'; // quick turns keep a conversation flowing
    if (/^claude-(fable-5-[12]|opus-5-5|opus-5$|sonnet-5-5)/.test(m)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
    const res = await call(doFetch, `${apiBase ?? 'https://api.anthropic.com'}/v1/messages`, { method: 'POST', headers, body: JSON.stringify(body) }, 'Claude');
    const d = await res.json();
    if (d.stop_reason === 'refusal') throw new AiError('The tutor couldn\'t answer that. Try saying it another way.');
    const block = (d.content ?? []).find((b) => b.type === 'text');
    if (!block) throw new AiError('The tutor gave no answer. Try again.');
    return JSON.parse(block.text);
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof SyntaxError) throw new AiError('The tutor\'s answer couldn\'t be read. Try again.');
    throw e;
  }
}

/** Your recording as text, with OpenAI's speech to text. lang is a two-letter code such as "es". */
export async function transcribe({ key, fetch: doFetch = fetch, apiBase, model }, { data, type, name }, lang) {
  if (!key) throw new AiError('Listening with OpenAI needs an OpenAI key in Settings. Or choose your browser\'s listening.');
  const form = new FormData();
  form.append('file', new Blob([data], { type }), name || 'speech.webm');
  form.append('model', model || 'gpt-4o-mini-transcribe');
  if (lang) form.append('language', lang);
  const res = await call(doFetch, `${apiBase ?? 'https://api.openai.com'}/v1/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form }, 'OpenAI');
  const d = await res.json();
  return String(d.text ?? '').trim();
}

/** The tutor's line as speech (MP3), with OpenAI's text to speech. */
export async function speak({ key, fetch: doFetch = fetch, apiBase, model }, text) {
  if (!key) throw new AiError('A spoken voice from OpenAI needs an OpenAI key in Settings. Or choose your browser\'s voice.');
  const res = await call(doFetch, `${apiBase ?? 'https://api.openai.com'}/v1/audio/speech`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: model || 'gpt-4o-mini-tts', voice: 'coral', input: text, response_format: 'mp3', instructions: 'Speak clearly, warmly and a little slowly, for someone learning the language.' }) }, 'OpenAI');
  return Buffer.from(await res.arrayBuffer());
}
