// Appel au service de voix en ligne, partagé par le serveur local (relais api/tts) et par le script
// d'enregistrement des textes fixes (tools/record-voice.mjs). Deux services possibles, selon les clés
// présentes dans .env : OpenAI (prioritaire s'il y a OPENAI_API_KEY), sinon ElevenLabs.
// Les clés restent sur cet ordinateur : le navigateur ne les voit jamais.

import { spawn } from 'node:child_process';

const DEFAULT_TONE = {
  fr: 'Parle en français, d\'une voix chaleureuse, posée et encourageante, comme une coach d\'échecs qui s\'adresse à un débutant.',
  en: 'Speak in English, in a warm, calm and encouraging voice, like a chess coach talking to a beginner.',
  es: 'Habla en español, con una voz cálida, tranquila y alentadora, como una entrenadora de ajedrez que se dirige a un principiante.',
  de: 'Sprich Deutsch, mit einer warmen, ruhigen und ermutigenden Stimme, wie eine Schachtrainerin, die mit einem Anfänger spricht.',
  zh: '请用普通话，以温暖、沉稳、鼓励的语气说话，像一位国际象棋教练在对初学者讲解。',
  ja: '日本語で、チェスのコーチが初心者に語りかけるように、温かく落ち着いた励ましの声で話してください。',
};
const toneFor = (lang) => DEFAULT_TONE[lang] || DEFAULT_TONE.fr;

// lang : 'fr' ou 'en' (langue de la phrase à lire ; par défaut celle de COACH_LANG, sinon le français).
export function voiceConfig(lang = process.env.COACH_LANG) {
  const env = process.env;
  if (env.OPENAI_API_KEY) {
    return {
      provider: 'openai', name: 'OpenAI', key: env.OPENAI_API_KEY,
      voice: env.OPENAI_TTS_VOICE || 'nova',
      model: env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
      // La consigne de .env ne vaut que pour le français : elle dit dans quelle langue parler.
      tone: ((lang || 'fr') === 'fr' && env.OPENAI_TTS_INSTRUCTIONS) || toneFor(lang),
      // OpenAI parle un peu lentement et ne suit pas les demandes de débit : le son est accéléré après coup.
      tempo: Number(env.OPENAI_TTS_TEMPO) || 1.12,
    };
  }
  return {
    provider: 'elevenlabs', name: 'ElevenLabs', key: env.ELEVENLABS_API_KEY || '',
    voice: env.ELEVENLABS_VOICE_ID || '',
    model: env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
  };
}

export const voiceAvailable = () => {
  const { key, voice } = voiceConfig();
  return !!(key && voice);
};

// Renvoie le son (MP3) d'une phrase. Lève une erreur avec .status si le service refuse.
export async function synthesize(text, { lang } = {}) {
  const c = voiceConfig(lang);
  if (!c.key || !c.voice) throw Object.assign(new Error('Clé ou voix manquante pour le service de voix'), { status: 503 });
  let res;
  if (c.provider === 'openai') {
    const body = { model: c.model, voice: c.voice, input: text, response_format: 'mp3' };
    // Les consignes de ton ne sont comprises que par les modèles « gpt-4o…-tts ».
    if (/^gpt-4o/.test(c.model)) body.instructions = c.tone;
    res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } else {
    // MP3 léger (22 kHz, 32 kbit/s) : suffisant pour une voix, et les fichiers restent petits dans l'app.
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(c.voice)}?output_format=mp3_22050_32`;
    res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': c.key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: c.model }),
    });
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw Object.assign(new Error(`${c.name} ${res.status} ${detail}`), { status: res.status });
  }
  const audio = Buffer.from(await res.arrayBuffer());
  return c.provider === 'openai' ? polish(audio, c.tempo) : audio;
}

// Met le son au format léger de l'app (MP3 mono, 22 kHz), au débit voulu et à un volume égal d'une phrase
// à l'autre, avec ffmpeg. Sans ffmpeg sur cet ordinateur, le son est rendu tel quel.
function polish(audio, tempo) {
  return new Promise((resolve) => {
    const filters = ['silenceremove=start_periods=1:start_threshold=-50dB', `atempo=${tempo}`, 'loudnorm=I=-16:TP=-1.5'];
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-af', filters.join(','),
      '-ar', '22050', '-ac', '1', '-b:a', '40k', '-f', 'mp3', 'pipe:1']);
    const out = [];
    ff.stdout.on('data', (d) => out.push(d));
    ff.on('error', () => resolve(audio));
    ff.on('close', (code) => resolve(code === 0 && out.length ? Buffer.concat(out) : audio));
    ff.stdin.on('error', () => {});
    ff.stdin.end(audio);
  });
}
