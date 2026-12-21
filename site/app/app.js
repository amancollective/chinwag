/* Chinwag's app: pick a situation, talk out loud (or type), and see what to fix after each turn.
   On GitHub Pages (or with #demo) it runs a demo with a scripted tutor: the same code as the
   server, on a pretend disk in this browser tab. Nothing is sent to an AI. */
(function () {
  'use strict';
  var E = window.ChinwagEngine;
  if (location.hash.indexOf('#demo') === 0) { try { sessionStorage.setItem('chinwag-demo', '1'); } catch (e) { /* private mode */ } history.replaceState(null, '', location.pathname + '#/practise'); }
  var DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:' || (function () { try { return sessionStorage.getItem('chinwag-demo') === '1'; } catch (e) { return false; } })();
  var S = null;
  var route = { view: 'practise', arg: null };
  var ui = { busy: false, listening: false, status: '', shown: {}, spoken: {} };
  var $ = function (id) { return document.getElementById(id); };
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  /* ------------------------------------------------------------ small helpers */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected') n[k] = Boolean(v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return n;
  }
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, 4200);
  }
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };
  var session = function (id) { return S.sessions.filter(function (s) { return s.id === id; })[0] || null; };
  function head(title, acts) { return el('div', { class: 'head' }, [el('h1', { text: title }), el('div', { class: 'acts' }, acts || [])]); }
  function field(label, input, hint) { return el('label', {}, [label, hint ? el('span', { class: 'hint', text: hint }) : null, input]); }
  var MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  function micIcon() { var d = new DOMParser().parseFromString(MIC, 'image/svg+xml'); return document.importNode(d.documentElement, true); }
  function setStatus(t) { ui.status = t; var n = document.querySelector('.status'); if (n) n.textContent = t; }

  /* ------------------------------------------------------------ talking to the server, or the demo */
  async function api(method, path, body, headers) {
    if (DEMO) return demo(method, path, body);
    var raw = body instanceof Blob;
    var res = await fetch(path, { method: method, credentials: 'same-origin', headers: Object.assign({ 'X-Chinwag': '1' }, body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}, headers || {}), body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    if (res.headers.get('content-type') === 'audio/mpeg' && res.ok) return res.blob();
    var data = {};
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (res.status === 401) { showLogin(data.passwordSet); throw new Error(data.error || 'Please sign in.'); }
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    if (data.sessions) S = data;
    return data;
  }
  async function act(method, path, body, done) {
    try { var r = await api(method, path, body); if (done) toast(typeof done === 'function' ? done(r) : done); render(); return r; } catch (e) { toast(e.message); return null; }
  }

  /* ------------------------------------------------------------ the demo: a scripted café conversation */
  var D = null;
  var SCRIPT = [
    { reply: '¡Hola! ¿Qué vas a tomar?', replyMeaning: 'Hi! What are you having?', hint: 'Quiero un café con leche y dos tostadas.', hintMeaning: 'I\'d like a latte and two pieces of toast.' },
    { reply: '¡Muy bien! ¿Para tomar aquí o para llevar?', replyMeaning: 'Great! For here or to take away?', hint: 'Para tomar aquí, por favor.', hintMeaning: 'For here, please.', praise: 'Lovely: "quiero" is the most natural way to order.', words: ['quiero', 'café con leche', 'tostadas'] },
    { reply: 'Perfecto. Son cinco euros con cincuenta.', replyMeaning: 'Perfect. That\'s five euros fifty.', hint: '¿Puedo pagar con tarjeta?', hintMeaning: 'Can I pay by card?', praise: 'Nice and polite with "por favor".', words: ['para tomar aquí', 'por favor'] },
    { reply: '¡Claro que sí! Aquí tienes. ¡Que aproveche!', replyMeaning: 'Of course! Here you go. Enjoy!', hint: '¡Gracias! Hasta luego.', hintMeaning: 'Thanks! See you later.', praise: 'A great question to have ready when you travel.', words: ['puedo', 'pagar con tarjeta'] },
    { reply: '¡Hasta luego!', replyMeaning: 'See you later!', hint: '', hintMeaning: '', praise: 'You got through the whole conversation. ¡Muy bien!', words: ['gracias', 'hasta luego'] },
  ];
  var plainText = function (t) { return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); };
  function scripted(s, said) {
    var step = Math.min(s.turns.filter(function (t) { return t.who === 'you'; }).length + 1, SCRIPT.length - 1);
    var x = SCRIPT[step];
    var expected = s.turns[s.turns.length - 1].hint;
    var match = !expected || plainText(said) === plainText(expected);
    if (!match && /tostada\b/.test(plainText(said)) && !/tostadas/.test(plainText(said))) return Object.assign({}, x, { praise: 'Nicely done otherwise.', fixes: [{ said: 'tostada', better: 'tostadas', why: 'More than one takes an s.' }], words: ['café con leche'] });
    return Object.assign({ fixes: match ? [] : [{ said: said, better: expected, why: 'In the demo, the tutor\'s lines are written in advance, so it can only check the suggested line. With your own key, the tutor answers whatever you say.' }], words: [] }, x, match ? {} : { praise: '' });
  }
  function demoState() { return JSON.parse(JSON.stringify(E.appState(D, { passwordSet: true, demo: true, aiKey: 'demo', openaiKey: '' }))); }
  async function demo(method, path, body) {
    var route = path.split('?')[0];
    var data = {};
    var m;
    try {
      if (route === '/api/sessions' && method === 'POST') {
        if (body.scenario !== 'cafe' || (body.lang || D.settings.lang) !== 'es') throw new Error('In the demo, the tutor only knows one conversation: ordering at a café, in Spanish. With your own key, every situation and language works.');
        data.id = D.start({ lang: 'es', level: body.level, scenario: 'cafe' }, SCRIPT[0]).id;
      } else if ((m = route.match(/^\/api\/sessions\/([a-f0-9]{12})\/say$/))) {
        var s = D.get(m[1]);
        D.addTurn(s.id, body.text, scripted(s, body.text), { heard: body.heard });
      } else if (route === '/api/transcribe' || route === '/api/speak') throw new Error('In the demo, OpenAI listening and voices are off. Your browser\'s own listening and voice still work.');
      else if (route !== '/api/state') { var r = E.handle(D, method, route, body); if (!r) throw new Error('Not found.'); data = r.data; }
    } catch (e) { throw new Error(e.message); }
    S = Object.assign(demoState(), data);
    return S;
  }
  function demoSeed() {
    var t = Date.now();
    D = new E.Store('demo', { now: function () { return t; } });
    // A finished conversation from earlier in the week, in French.
    var days = [6, 5, 4, 3, 2, 1];
    var counts = [4, 6, 3, 7, 5, 6];
    days.forEach(function (d, i) {
      t = Date.now() - d * 864e5;
      var s = D.start({ lang: 'fr', level: 'beginner', scenario: i % 2 ? 'train' : 'weekend' }, i % 2 ? { reply: 'Bonjour ! Vous allez où ?', replyMeaning: 'Hello! Where are you going?', hint: 'Je vais à Lyon, s\'il vous plaît.', hintMeaning: 'I\'m going to Lyon, please.' } : { reply: 'Salut ! Tu as fait quoi ce week-end ?', replyMeaning: 'Hi! What did you do at the weekend?', hint: 'Je suis allé au marché.', hintMeaning: 'I went to the market.' });
      for (var k = 0; k < counts[i]; k++) D.addTurn(s.id, i % 2 ? 'Je vais à Lyon' : 'Je suis allé au marché avec ma sœur', k === 0 ? { reply: i % 2 ? 'Très bien. Aller simple ou aller-retour ?' : 'Super ! Tu as acheté quoi ?', replyMeaning: i % 2 ? 'Very good. One way or return?' : 'Great! What did you buy?', fixes: i % 2 ? [{ said: 'Je vais à Lyon', better: 'Je vais à Lyon, s\'il vous plaît', why: 'At a ticket office, adding "please" sounds more natural.' }] : [], praise: 'Clear and well put.', words: i % 2 ? ['je vais'] : ['je suis allé', 'marché'], hint: i % 2 ? 'Aller-retour, s\'il vous plaît.' : 'J\'ai acheté des fraises.', hintMeaning: i % 2 ? 'Return, please.' : 'I bought some strawberries.' } : { reply: 'D\'accord !', replyMeaning: 'OK!', praise: 'Good.', words: [] });
    });
    t = Date.now();
    D.now = function () { return Date.now(); };
    D.savePhrase({ text: '¿Puedo pagar con tarjeta?', meaning: 'Can I pay by card?', lang: 'es' });
    D.savePhrase({ text: 'Aller-retour, s\'il vous plaît.', meaning: 'Return, please.', lang: 'fr' });
    D.setSettings({ lang: 'es', level: 'beginner', native: 'en' });
  }

  /* ------------------------------------------------------------ voices */
  var playing = null;
  async function sayAloud(text, lang) {
    if (!text || S.settings.voice === 'off') return;
    if (S.settings.voice === 'openai' && !DEMO) {
      try {
        var blob = await api('POST', '/api/speak', { text: text });
        if (playing) { playing.pause(); URL.revokeObjectURL(playing.src); }
        playing = new Audio(URL.createObjectURL(blob));
        await playing.play();
      } catch (e) { toast(e.message); }
      return;
    }
    if (!window.speechSynthesis) { toast('This browser can\'t speak aloud. Read the line instead.'); return; }
    var u = new SpeechSynthesisUtterance(text);
    u.lang = (S.languages[lang] || {}).speech || 'es-ES';
    u.rate = 0.9;
    var v = speechSynthesis.getVoices().filter(function (x) { return x.lang && x.lang.replace('_', '-').indexOf(u.lang.slice(0, 2)) === 0; });
    if (v.length) u.voice = v.filter(function (x) { return x.lang.replace('_', '-') === u.lang; })[0] || v[0];
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  /* ------------------------------------------------------------ listening */
  var rec = null, recorder = null;
  async function say(s, text, heard) {
    if (!text.trim()) return;
    ui.busy = true; setStatus('The tutor is answering…'); render();
    try {
      await api('POST', '/api/sessions/' + s.id + '/say', { text: text, heard: heard });
      setStatus('');
      var last = session(s.id).turns.slice(-1)[0];
      if (last && last.who === 'tutor') sayAloud(last.text, s.lang);
    } catch (e) { toast(e.message); setStatus(''); }
    ui.busy = false; render();
  }
  function stopListening() {
    if (rec) { try { rec.stop(); } catch (e) { /* already stopped */ } }
    if (recorder && recorder.state === 'recording') recorder.stop();
  }
  async function listen(s) {
    if (ui.listening) { stopListening(); return; }
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (S.settings.listen === 'openai' && !DEMO) {
      if (!navigator.mediaDevices || !window.MediaRecorder) { toast('This browser can\'t record. Type instead.'); return; }
      var stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Chinwag needs your microphone to listen. Allow it in your browser, or type instead.'); return; }
      var chunks = [];
      var type = ['audio/webm', 'audio/mp4', 'audio/ogg'].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0] || '';
      recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = async function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        ui.listening = false; setStatus('Working out what you said…'); render();
        var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        var ext = /mp4/.test(blob.type) ? '.mp4' : /ogg/.test(blob.type) ? '.ogg' : '.webm';
        try { var r = await api('POST', '/api/transcribe?lang=' + s.lang, blob, { 'X-Filename': 'turn' + ext }); if (r.text) say(s, r.text, true); else { setStatus('Chinwag didn\'t catch that. Try again, a little closer to the microphone.'); } } catch (e) { toast(e.message); setStatus(''); }
      };
      recorder.start();
      ui.listening = true; setStatus('Listening. Press the button again when you\'ve finished.'); render();
      return;
    }
    if (!Recognition) { toast('This browser can\'t listen. Type your answer, or try Chrome, Edge or Safari.'); return; }
    rec = new Recognition();
    rec.lang = (S.languages[s.lang] || {}).speech || 'es-ES';
    rec.interimResults = true;
    rec.continuous = false;
    var finalText = '';
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) finalText += e.results[i][0].transcript; else interim += e.results[i][0].transcript; }
      setStatus('Heard: ' + (finalText + ' ' + interim).trim());
    };
    rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Chinwag needs your microphone to listen. Allow it in your browser, or type instead.'); else if (e.error === 'no-speech') setStatus('Chinwag didn\'t hear anything. Press the button and speak when you\'re ready.'); };
    rec.onend = function () { ui.listening = false; rec = null; render(); if (finalText.trim()) say(s, finalText.trim(), true); };
    try { rec.start(); ui.listening = true; setStatus('Listening… speak when you\'re ready.'); render(); } catch (e) { toast('Chinwag couldn\'t start listening. Try again.'); }
  }

  /* ------------------------------------------------------------ sign-in */
  function showLogin(passwordSet) {
    $('shell').hidden = true;
    $('login').hidden = false;
    $('login-error').textContent = passwordSet === false ? 'Chinwag only opens on the computer it runs on until you set CHINWAG_PASSWORD.' : '';
    $('login-password').focus();
  }
  $('login-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    try {
      var res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chinwag': '1' }, body: JSON.stringify({ password: $('login-password').value }) });
      var d = await res.json();
      if (!res.ok) { $('login-error').textContent = d.error; return; }
      $('login-password').value = '';
      await boot();
    } catch (e) { $('login-error').textContent = 'Chinwag can\'t be reached. Is it running?'; }
  });

  /* ------------------------------------------------------------ views */
  function viewPractise() {
    var st = S.settings;
    var lang = el('select', { 'aria-label': 'Language you\'re learning', onchange: function () { act('PUT', '/api/settings', { lang: this.value }); } }, Object.keys(S.languages).filter(function (k) { return k !== st.native; }).map(function (k) { return el('option', { value: k, text: S.languages[k].name, selected: k === st.lang }); }));
    var level = el('select', { 'aria-label': 'Level', onchange: function () { act('PUT', '/api/settings', { level: this.value }); } }, Object.keys(S.levels).map(function (k) { return el('option', { value: k, text: S.levels[k], selected: k === st.level }); }));
    var out = [head('Practise speaking', [lang, level])];
    if (!st.ai.hasKey) out.push(el('p', { class: 'notice warn' }, ['Add your Claude or OpenAI API key in ', el('a', { href: '#/settings', text: 'Settings' }), ' to start. Chinwag uses your own key.']));
    var max = Math.max.apply(null, S.week.map(function (d) { return d.count; }).concat([1]));
    var total = S.week.reduce(function (a, d) { return a + d.count; }, 0);
    out.push(el('div', { class: 'card' }, [el('h2', { text: 'Your week' }), el('p', { class: 'mute', text: total ? plural(total, 'sentence') + ' spoken out loud in the last 7 days. A few minutes a day is plenty.' : 'Sentences you speak show up here. A few minutes a day is plenty.' }),
      el('div', { class: 'week', role: 'img', 'aria-label': S.week.map(function (d) { return d.day + ': ' + d.count; }).join(', ') }, S.week.map(function (d) {
        var bar = el('span', { class: 'b' }); bar.style.height = (d.count / max * 100) + '%';
        var name = new Date(d.day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
        return el('div', { class: 'd' }, [bar, el('b', { text: String(d.count) }), el('span', { text: name })]);
      }))]));
    var groups = {};
    Object.keys(S.scenarios).forEach(function (k) { var x = S.scenarios[k]; (groups[x.group] = groups[x.group] || []).push(k); });
    out.push(el('h2', { text: 'What would you like to practise?' }));
    Object.keys(groups).forEach(function (g) {
      out.push(el('h3', { text: g }), el('div', { class: 'scen' }, groups[g].map(function (k) {
        var x = S.scenarios[k];
        return el('button', { type: 'button', disabled: ui.busy, onclick: async function () {
          ui.busy = true; render(); toast('Starting…');
          try { var r = await api('POST', '/api/sessions', { lang: st.lang, level: st.level, scenario: k }); location.hash = '#/c/' + r.id; var c = session(r.id); sayAloud(c.turns[0].text, c.lang); } catch (e) { toast(e.message); }
          ui.busy = false; render();
        } }, [el('b', { text: x.name }), el('span', { text: x.you })]);
      })));
    });
    if (S.sessions.length) out.push(el('div', { class: 'card' }, [el('h2', { text: 'Your conversations' }), el('table', {}, [el('tbody', {}, S.sessions.slice(0, 12).map(function (s) {
      var n = s.turns.filter(function (t) { return t.who === 'you'; }).length;
      return el('tr', {}, [el('td', {}, [el('a', { href: '#/c/' + s.id, text: (S.scenarios[s.scenario] || {}).name || 'Conversation' }), el('span', { class: 'sub', text: S.languages[s.lang].name + ' · ' + S.levels[s.level] })]), el('td', { class: 'mute r', text: plural(n, 'turn') }), el('td', { class: 'mute r', text: new Date(s.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) })]);
    }))])]));
    return out;
  }

  function viewConversation(s) {
    if (!s) return [head('Not found'), el('p', { text: 'That conversation isn\'t here any more.' })];
    var sc = S.scenarios[s.scenario] || {};
    var out = [head(sc.name || 'Conversation', [el('span', { class: 'mute', text: S.languages[s.lang].name + ' · ' + S.levels[s.level] }), el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: function () { if (confirm('Delete this conversation?')) act('DELETE', '/api/sessions/' + s.id, undefined, 'Deleted.').then(function (r) { if (r) location.hash = '#/practise'; }); } })])];
    out.push(el('p', { class: 'mute', text: sc.you }));
    var chat = el('div', { class: 'chat', 'aria-live': 'polite' });
    var lastTutor = null;
    s.turns.forEach(function (t, i) {
      var key = s.id + ':' + i;
      if (t.who === 'tutor') {
        lastTutor = t;
        chat.appendChild(el('div', { class: 'msg tutor' }, [el('div', { class: 't', lang: s.lang, text: t.text }), ui.shown[key] ? el('div', { class: 'm', text: t.meaning }) : null,
          el('div', { class: 'tools' }, [el('button', { class: 'link', type: 'button', text: 'Hear it again', onclick: function () { sayAloud(t.text, s.lang); } }), t.meaning ? el('button', { class: 'link', type: 'button', text: ui.shown[key] ? 'Hide meaning' : 'What does it mean?', onclick: function () { ui.shown[key] = !ui.shown[key]; render(); } }) : null])]));
      } else {
        chat.appendChild(el('div', { class: 'msg you' }, [el('div', { class: 't', lang: s.lang, text: t.text }), t.heard ? el('div', { class: 'heard', text: 'What Chinwag heard' }) : null]));
        var fb = [];
        (t.fixes || []).forEach(function (f) {
          fb.push(el('div', { class: 'fix' }, [el('div', {}, [f.said ? el('del', { lang: s.lang, text: f.said }) : null, f.said ? ' → ' : '', el('ins', { lang: s.lang, text: f.better })]), el('div', { class: 'mute', text: f.why }), el('div', {}, [el('button', { class: 'link', type: 'button', text: 'Save this', onclick: function () { act('POST', '/api/phrases', { text: f.better, meaning: f.why, lang: s.lang }, function (r) { return r.saved ? 'Saved to your phrases.' : 'Already saved.'; }); } })])]));
        });
        if (t.praise) fb.push(el('div', { class: (t.fixes || []).length ? '' : 'ok', text: t.praise }));
        if ((t.words || []).length) fb.push(el('div', { class: 'chips' }, [el('span', { class: 'mute', text: 'Words you used:' })].concat(t.words.map(function (w) { return el('span', { class: 'chip', lang: s.lang, text: w }); }))));
        if (fb.length) chat.appendChild(el('div', { class: 'fb', 'aria-label': 'Feedback on your turn' }, fb));
      }
    });
    if (lastTutor && lastTutor.hint && !ui.busy) chat.appendChild(el('div', { class: 'hint' }, [el('div', { class: 'mute', text: 'Your turn. You could say:' }), el('div', { class: 't', lang: s.lang, text: lastTutor.hint }), el('div', { class: 'm mute', text: lastTutor.hintMeaning }),
      el('div', { class: 'tools' }, [el('button', { class: 'link', type: 'button', text: 'Hear it', onclick: function () { sayAloud(lastTutor.hint, s.lang); } }), el('button', { class: 'link', type: 'button', text: 'Save this', onclick: function () { act('POST', '/api/phrases', { text: lastTutor.hint, meaning: lastTutor.hintMeaning, lang: s.lang }, function (r) { return r.saved ? 'Saved to your phrases.' : 'Already saved.'; }); } })])]));
    out.push(chat);
    var input = el('input', { type: 'text', placeholder: 'Or type your answer', 'aria-label': 'Type your answer', lang: s.lang, disabled: ui.busy });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && input.value.trim()) { var v = input.value; input.value = ''; say(s, v, false); } });
    var mic = el('button', { class: 'mic' + (ui.listening ? ' on' : ''), type: 'button', 'aria-label': ui.listening ? 'Stop listening' : 'Speak your answer', disabled: ui.busy, onclick: function () { listen(s); } }, [micIcon()]);
    out.push(el('div', { class: 'dock' }, [el('p', { class: 'status', role: 'status', text: ui.status }), el('div', { class: 'inner' }, [mic, input, el('button', { class: 'btn', type: 'button', text: 'Send', disabled: ui.busy, onclick: function () { if (input.value.trim()) { var v = input.value; input.value = ''; say(s, v, false); } } })])]));
    return out;
  }

  function viewPhrases() {
    var out = [head('Saved phrases')];
    if (!S.phrases.length) return out.concat([el('div', { class: 'card empty' }, [el('p', { text: 'Phrases you save from your conversations show up here, to say again later.' })])]);
    var byLang = {};
    S.phrases.forEach(function (p) { (byLang[p.lang] = byLang[p.lang] || []).push(p); });
    Object.keys(byLang).forEach(function (l) {
      out.push(el('div', { class: 'card' }, [el('h2', { text: S.languages[l].name })].concat(byLang[l].map(function (p) {
        return el('div', { class: 'phrase' }, [el('div', {}, [el('div', { class: 't', lang: l, text: p.text }), p.meaning ? el('div', { class: 'mute', text: p.meaning }) : null]), el('div', { class: 'acts' }, [el('button', { class: 'btn small', type: 'button', text: 'Hear it', onclick: function () { sayAloud(p.text, l); } }), el('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: function () { act('DELETE', '/api/phrases/' + p.id, undefined, 'Removed.'); } })])]);
      }))));
    });
    return out;
  }

  function viewSettings() {
    var s = S.settings;
    var native = el('select', {}, Object.keys(S.languages).map(function (k) { return el('option', { value: k, text: S.languages[k].name, selected: k === s.native }); }));
    var provider = el('select', { disabled: s.ai.keyFromServer }, [['anthropic', 'Claude (Anthropic)'], ['openai', 'OpenAI']].map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === s.ai.provider }); }));
    var key = el('input', { type: 'password', autocomplete: 'off', placeholder: s.ai.hasKey ? 'A key is saved. Type a new one to replace it.' : 'Paste your API key', disabled: s.ai.keyFromServer });
    var model = el('input', { type: 'text', value: s.ai.model, placeholder: s.ai.provider === 'openai' ? 'gpt-4.1-mini' : 'claude-opus-5-5' });
    var listenSel = el('select', {}, [['browser', 'My browser (free; Chrome sends your voice to Google, Safari to Apple)'], ['openai', 'OpenAI speech to text (needs an OpenAI key)']].map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === s.listen }); }));
    var voiceSel = el('select', {}, [['browser', 'My browser\'s voice (free)'], ['openai', 'OpenAI\'s voice (needs an OpenAI key)'], ['off', 'Don\'t speak; I\'ll read']].map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === s.voice }); }));
    var oaKey = el('input', { type: 'password', autocomplete: 'off', placeholder: s.hasOpenAi ? 'A key is ready to use. Type a new one to replace it.' : 'Only if you choose OpenAI above' });
    return [head('Settings'),
      el('div', { class: 'card form' }, [el('h2', { text: 'You' }), field('Your own language', native, 'Meanings and corrections are written in this language'),
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () { act('PUT', '/api/settings', { native: native.value }, 'Saved.'); } })])]),
      el('div', { class: 'card form' }, [el('h2', { text: 'The tutor' }),
        el('p', { class: 'mute', text: 'Chinwag sends the conversation so far, the situation and your level to the AI service you pick, using your key. You pay the service for what you use; a conversation of a few minutes is a handful of short requests. Nothing else leaves your server, and the key never goes to the browser.' }),
        s.ai.keyFromServer ? el('p', { class: 'mute', text: 'The key is set on the server (CHINWAG_AI_KEY), so it isn\'t changed here.' }) : null,
        el('div', { class: 'row' }, [field('Service', provider), field('API key', key), field('Model', model, 'Leave empty for the default')]),
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () {
          var body = { ai: { model: model.value } };
          if (!s.ai.keyFromServer) { body.ai.provider = provider.value; if (key.value) body.ai.key = key.value; }
          act('PUT', '/api/settings', body, 'Saved.');
        } })])]),
      el('div', { class: 'card form' }, [el('h2', { text: 'Listening and speaking' }),
        field('Listening to you', listenSel), field('The tutor\'s voice', voiceSel), field('OpenAI key for listening and the voice', oaKey, 'Not needed if your tutor key above is an OpenAI one'),
        el('p', { class: 'hint', text: 'Chinwag shows what it heard, which is a rough sign of how clearly you spoke. It doesn\'t grade your pronunciation.' }),
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () { var b = { listen: listenSel.value, voice: voiceSel.value }; if (oaKey.value) b.openaiKey = oaKey.value; act('PUT', '/api/settings', b, 'Saved.'); } }), el('button', { class: 'btn', type: 'button', text: 'Test the voice', onclick: function () { sayAloud('¡Hola! Vamos a practicar.', 'es'); } })])]),
      DEMO ? null : el('div', { class: 'card' }, [el('h2', { text: 'Sign out' }), el('button', { class: 'btn', type: 'button', text: 'Sign out', onclick: async function () { await fetch('/api/logout', { method: 'POST', headers: { 'X-Chinwag': '1' } }); location.reload(); } })]),
    ];
  }

  /* ------------------------------------------------------------ routing */
  function readRoute() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    route = parts[0] === 'c' && parts[1] ? { view: 'c', arg: parts[1] } : { view: ['phrases', 'settings'].indexOf(parts[0]) >= 0 ? parts[0] : 'practise' };
  }
  function render() {
    if (!S) return;
    var main = $('main');
    var views = route.view === 'c' ? viewConversation(session(route.arg)) : route.view === 'phrases' ? viewPhrases() : route.view === 'settings' ? viewSettings() : viewPractise();
    main.replaceChildren.apply(main, views.filter(Boolean));
    document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === route.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('q-count') && ($('q-count').hidden = true);
    $('biz-name').textContent = S.languages[S.settings.lang].name + ' · ' + S.levels[S.settings.level];
    if (route.view === 'c') { var c = main.querySelector('.chat'); if (c && c.lastElementChild && c.lastElementChild.scrollIntoView) c.lastElementChild.scrollIntoView({ block: 'end' }); }
  }
  window.addEventListener('hashchange', function () { stopListening(); ui.status = ''; readRoute(); render(); window.scrollTo(0, 0); $('main').focus({ preventScroll: true }); });

  async function boot() {
    if (DEMO) { $('demo-bar').hidden = false; demoSeed(); S = demoState(); }
    else await api('GET', '/api/state');
    $('login').hidden = true;
    $('shell').hidden = false;
    readRoute();
    render();
  }
  boot().catch(function (e) { if (!$('login').hidden) return; document.body.appendChild(el('p', { class: 'error pad', text: e.message })); });
})();
