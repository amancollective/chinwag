// What the tutor knows: languages, levels and scenarios, what it's told, and how its answers are read.

export const LANGUAGES = {
  es: { name: 'Spanish', speech: 'es-ES' }, fr: { name: 'French', speech: 'fr-FR' }, de: { name: 'German', speech: 'de-DE' },
  it: { name: 'Italian', speech: 'it-IT' }, pt: { name: 'Portuguese', speech: 'pt-BR' }, nl: { name: 'Dutch', speech: 'nl-NL' },
  sv: { name: 'Swedish', speech: 'sv-SE' }, pl: { name: 'Polish', speech: 'pl-PL' }, ja: { name: 'Japanese', speech: 'ja-JP' },
  ko: { name: 'Korean', speech: 'ko-KR' }, zh: { name: 'Mandarin Chinese', speech: 'zh-CN' }, en: { name: 'English', speech: 'en-US' },
};

export const LEVELS = {
  beginner: { name: 'Beginner', how: 'Use short, simple sentences in the present tense and very common words. Speak slowly and clearly.' },
  intermediate: { name: 'Intermediate', how: 'Use everyday sentences with past and future tenses and common idioms. Ask open questions.' },
  advanced: { name: 'Advanced', how: 'Talk naturally, as with a friend or colleague, with varied grammar and vocabulary. Ask for opinions and reasons.' },
};

export const SCENARIOS = {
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
export const SCHEMA = {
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

export function systemPrompt({ lang, native, level, scenario }) {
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
export function turnMessage(turns, said) {
  const history = turns.slice(-16).map((t) => `${t.who === 'tutor' ? 'You' : 'Learner'}: ${t.text}`).join('\n');
  if (said === undefined) return 'Start the conversation with your first line, in role. There\'s no learner turn yet, so leave fixes, praise and words empty.';
  return `${history ? `The conversation so far:\n${history}\n\n` : ''}The learner just said: ${said}`;
}

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** The model's answer, made tidy and safe to show. */
export function readAnswer(a) {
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
