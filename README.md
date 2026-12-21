<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/chinwag-logo-on-dark.svg">
    <img src="assets/brand/chinwag-logo.svg" alt="Chinwag" width="300">
  </picture>
</p>

<p align="center"><b>Speaking practice that waits for you.</b><br>Chinwag is a patient AI tutor you talk to out loud, in the language you're learning. Pick an everyday situation and your level, say your line, and get a gentle correction after each turn. It uses your own AI key, and you host it.</p>

<p align="center">
  <a href="https://amancollective.github.io/chinwag/app/"><b>Try the demo</b></a> ·
  <a href="#install-it">Install it</a> ·
  <a href="#listening-and-the-tutors-voice">Listening and voice</a> ·
  <a href="#what-its-good-at-and-what-it-isnt">What it isn't</a>
</p>

![Chinwag's practice page for "Ordering at a café" in Spanish: the tutor asks what you're having, your answer, a correction from "tostada" to "tostadas", the tutor's next line and a suggested reply, with a chart of the week's practice and saved phrases.](docs/example.png)

## What it does

Most people who learn a language from apps can read far more than they can say. Speaking is the part that needs practice, and practising with a person can feel like a lot of pressure. Chinwag gives you someone to talk to who never gets impatient.

1. **Pick a situation.** Ordering at a café, buying a train ticket, introducing yourself at work, a job interview, chatting about the weekend, or free talk. Thirteen in all.
2. **Talk.** Press the microphone and say your line out loud, or type it. The tutor plays their part, at your level, and keeps the conversation going.
3. **Learn from each turn.** After every line you get up to two corrections, each with a short reason in your own language, a word of praise when it's earned, and the useful words you used. If you get stuck, there's always a suggestion for what you could say next.
4. **Keep what you learn.** Save any correction or phrase with one press. **Saved phrases** keeps them, with their meaning, to look back over.

Also:

- **12 languages:** Spanish, French, German, Italian, Portuguese, Dutch, Swedish, Polish, Japanese, Korean, Mandarin Chinese and English. Explanations come in the language you already speak.
- **Three levels.** Beginner keeps to short sentences and common words. Intermediate brings in past and future tenses and everyday idioms. Advanced talks naturally, like a friend or colleague.
- **Your week.** A small chart shows how many sentences you've said out loud each day. There are no streaks to lose.

[Try the demo](https://amancollective.github.io/chinwag/app/). It runs in your browser with a short, scripted Spanish conversation at a café and some past practice. Nothing is sent anywhere. The demo's tutor follows a script, so it can only answer the lines it expects, and says so if you go off-script. With your own key, the tutor answers whatever you say.

## What it's good at, and what it isn't

Chinwag is good for getting comfortable saying things out loud, and for catching grammar and word-choice mistakes as you make them.

- **It doesn't grade your pronunciation.** Chinwag turns your voice into text, then the tutor reads the text. It shows you **What Chinwag heard**, so if the words come out wrong, that's a clue your pronunciation needs work, but it can't tell you which sound was off.
- **The tutor can be wrong.** AI models are good at everyday language and occasionally correct something that was fine, or miss a mistake. Treat a correction as a suggestion, and check anything important with a teacher or a dictionary.
- **It isn't a course.** There are no lessons, vocabulary lists or tests. It's for practice alongside whatever you're already learning with.
- It's for one person, with one password.

## Install it

**To try it on your own computer:** you need [Node.js](https://nodejs.org) 22 or newer. Chinwag has no other dependencies.

```bash
git clone https://github.com/amancollective/chinwag.git
cd chinwag
npm start
```

Open [http://localhost:8080](http://localhost:8080), go to **Settings**, and add your AI key. Without a password Chinwag only answers on that computer, which is fine if that's where you'll practise. Your browser lets a page use the microphone on `localhost` or over HTTPS, so on another computer it needs HTTPS (Render gives you that).

**On Render:** fork this repository, then in [Render](https://render.com) choose **New**, then **Blueprint**, and pick your fork. You can leave the keys empty and add them in the app later. Your practice history is kept on a disk, which needs one of Render's paid plans. Sign in with the `CHINWAG_PASSWORD` that Render made for you, under **Environment**.

**With Docker:**

```bash
docker build -t chinwag .
docker run -d -p 8080:8080 -v chinwag-data:/data \
  -e CHINWAG_PASSWORD='choose-a-long-password' \
  chinwag
```

Put it behind your usual HTTPS proxy, and set `CHINWAG_TRUST_PROXY=1` if the proxy is on another machine.

## Your AI key

The tutor needs a key from [Anthropic](https://console.anthropic.com) (Claude) or [OpenAI](https://platform.openai.com), entered in **Settings** or set as `CHINWAG_AI_KEY`. The key stays on your server and never goes to the browser.

- **What's sent.** Each turn sends the situation, your level, the language you speak and the one you're learning, and the conversation so far (the last 16 lines). Nothing else.
- **What it costs.** You pay the AI service for what you use. Each line you say is one request.
- **Which model.** `claude-opus-5-5` on Claude, or `gpt-4.1-mini` on OpenAI, unless you name another model in Settings. `claude-haiku-5-5` costs less per turn and answers faster.

## Listening and the tutor's voice

You choose how Chinwag hears you and how the tutor speaks, in **Settings**.

**Listening**

- **Your browser** (the default). Free and quick. It works in Chrome, Edge and Safari, not Firefox. Your browser may send your voice to its maker (Google or Apple) to turn it into text.
- **OpenAI.** Your browser records each turn and Chinwag sends it to OpenAI's speech-to-text service with your OpenAI key. It works in any modern browser, and it's better at accents and at hearing exactly what you said, mistakes included. It costs a little per minute of speech.

**The tutor's voice**

- **Your browser** (the default). Free. How it sounds depends on the voices your computer has for that language. Most computers have good ones for the big languages.
- **OpenAI.** A natural, clear voice, spoken a little slowly for learners, for any of the 12 languages. It costs a little per line.
- **Off.** Read the tutor's lines instead.

Both OpenAI options use an OpenAI key, set in **Settings** or as `CHINWAG_OPENAI_KEY`. If your tutor runs on OpenAI, the same key is used. You can always type instead of speaking.

## Settings

| Setting | What it does |
| --- | --- |
| `CHINWAG_PASSWORD` | Your password. Needed on any server. Without it, Chinwag only answers on the computer it runs on. |
| `CHINWAG_AI_KEY` | Optional. Your Claude or OpenAI key for the tutor, instead of entering it in the app. |
| `CHINWAG_AI_PROVIDER` | `anthropic` (the default) or `openai`. |
| `CHINWAG_AI_MODEL` | Optional. A different model name. |
| `CHINWAG_OPENAI_KEY` | Optional. An OpenAI key for listening and the tutor's voice. |
| `CHINWAG_SECRET` | Optional. Signs your sign-in cookie. Set a long random value so sign-ins survive restarts. |
| `CHINWAG_DATA_DIR` | Where everything is kept. Default `./data`. |
| `CHINWAG_TRUST_PROXY` | Set to `1` behind a proxy such as Render's. |
| `PORT`, `HOST` | Where to listen. Default `127.0.0.1:8080`; use `HOST=0.0.0.0` on a server. |

Everything is kept in the data folder: `chinwag.json` (your conversations and saved phrases) and `config.json` (settings and your keys, readable only by the account running Chinwag). Recordings aren't kept: each one is passed on to be turned into text and then dropped. Back up that folder if you want to keep your history.

## Making changes

```bash
npm test        # the tutor's prompts and answers (with a pretend AI service), the server and the browser copy
npm run build   # copy src/ into site/shared/engine.js after you change it; the demo uses that copy
```

To add a situation, add it to `SCENARIOS` in `src/tutor.js`. To add a language, add it to `LANGUAGES` with its speech code. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Want help?

Chinwag is made by **Aman Dudeja**. If you'd like it set up for a class, a team or a language school, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Chinwag is released under the [MIT Licence](LICENSE). You can use it, change it and build on it, for free, for anything, including in your own products. We chose MIT because a practice tool is most useful when teachers, schools and other apps can adapt it freely.

The fonts are under the SIL Open Font Licence (see [site/fonts](site/fonts/README.md)). AI and speech service names belong to their owners, and Chinwag isn't connected with any of them. The Chinwag name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them.

## Contributing

Bug reports, ideas and fixes are welcome, especially from people who teach or speak the languages Chinwag offers: if the tutor gets something wrong in your language, an example helps a lot. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
