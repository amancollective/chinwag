import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserEngine } from '../scripts/build-engine.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the browser copy of the code is up to date (run "npm run build" if this fails)', () => {
  assert.equal(fs.readFileSync(path.join(root, 'site/shared/engine.js'), 'utf8'), browserEngine());
});

test('the browser copy keeps conversations like the server', () => {
  const window = {};
  new Function('window', 'crypto', 'btoa', fs.readFileSync(path.join(root, 'site/shared/engine.js'), 'utf8'))(window, globalThis.crypto, globalThis.btoa);
  const E = window.ChinwagEngine;
  const store = new E.Store('demo');
  const c = store.start({ lang: 'es', level: 'beginner', scenario: 'cafe' }, { reply: 'Hola', hint: 'Quiero un café' });
  store.addTurn(c.id, 'quiero un cafe', { reply: 'Bien', fixes: [{ said: 'cafe', better: 'café', why: 'accent' }] });
  assert.equal(c.turns.length, 3);
  assert.equal(E.appState(store).week.at(-1).count, 1);
  assert.equal(E.handle(store, 'GET', '/api/nothing', {}), null);
});

test('the app builds its pages without inserting HTML from data', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(fs.readFileSync(path.join(root, 'site/app/app.js'), 'utf8')));
});
