// Petit serveur statique local : `npm start`, puis ouvrir http://localhost:5173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { synthesize, voiceAvailable, voiceConfig } from './tools/voice-service.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 5173;
// Par défaut, le jeu n'est accessible que depuis cet ordinateur. HOST=0.0.0.0 l'ouvre au réseau local.
const host = process.env.HOST || '127.0.0.1';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
};

// ---------- Discussion avec le coach : relais vers Claude ----------
// La clé d'API reste sur cet ordinateur (variable ANTHROPIC_API_KEY, par exemple dans un fichier .env) :
// le navigateur ne la voit jamais. Sans clé, le jeu fonctionne normalement, sans la discussion.
const MODEL = process.env.COACH_MODEL || 'claude-opus-5-5';
let client = null;
if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) {
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic();
  } catch {
    console.log('Discussion avec le coach désactivée : lance « npm install » pour installer le SDK Anthropic.');
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 200_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function handleChat(req, res) {
  if (!client) return sendJson(res, 503, { error: 'no_key' });
  // Seule la page du jeu elle-même peut utiliser le relais (pas un autre site ouvert dans le navigateur).
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return sendJson(res, 403, { error: 'forbidden' });
  let body;
  try { body = await readJson(req); } catch { return sendJson(res, 400, { error: 'bad_request' }); }
  if (!Array.isArray(body.messages) || !body.messages.length) return sendJson(res, 400, { error: 'bad_request' });
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      messages: body.messages,
      ...(Array.isArray(body.tools) && body.tools.length ? { tools: body.tools } : {}),
    });
    sendJson(res, 200, { content: response.content, stop_reason: response.stop_reason });
  } catch (err) {
    const status = err && err.status;
    console.error('Discussion avec le coach :', status || '', err && err.message);
    sendJson(res, status === 429 ? 429 : 502, { error: status === 401 ? 'bad_key' : status === 429 ? 'rate_limited' : 'failed' });
  }
}

// ---------- Voix du coach : relais vers le service de voix en ligne ----------
// Seules les phrases qui ne sont pas préenregistrées (dossier audio/) arrivent ici.
async function handleTts(req, res) {
  if (!voiceAvailable()) return sendJson(res, 503, { error: 'no_key' });
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return sendJson(res, 403, { error: 'forbidden' });
  let body;
  try { body = await readJson(req, 10_000); } catch { return sendJson(res, 400, { error: 'bad_request' }); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 800) return sendJson(res, 400, { error: 'bad_request' });
  try {
    const audio = await synthesize(text, { lang: ['en', 'es', 'de', 'zh', 'ja'].includes(body.lang) ? body.lang : 'fr' });
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
    res.end(audio);
  } catch (err) {
    console.error('Voix du coach :', err && err.message);
    sendJson(res, err && err.status === 429 ? 429 : 502, { error: 'failed' });
  }
}

createServer(async (req, res) => {
  const route = new URL(req.url, 'http://x').pathname;
  if (route === '/api/chat/status') return sendJson(res, 200, { available: !!client });
  if (route === '/api/chat') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method' });
    return handleChat(req, res);
  }
  if (route === '/api/tts/status') return sendJson(res, 200, { available: voiceAvailable() });
  if (route === '/api/tts') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method' });
    return handleTts(req, res);
  }
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root) || file.slice(root.length).split(sep).some((part) => part.startsWith('.'))) throw new Error('forbidden');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Introuvable');
  }
}).listen(port, host, () => {
  console.log(`Coup par coup : http://localhost:${port}`);
  console.log(client ? `Discussion avec le coach activée (${MODEL}).` : 'Discussion avec le coach désactivée : pas de clé ANTHROPIC_API_KEY (voir .env.example).');
  console.log(voiceAvailable() ? `Voix en ligne activée (${voiceConfig().name}, ${voiceConfig().model}).` : 'Voix en ligne désactivée : pas de OPENAI_API_KEY, ni de ELEVENLABS_API_KEY avec ELEVENLABS_VOICE_ID (voir .env.example).');
  if (host !== '127.0.0.1') {
    // Adresses à ouvrir depuis un autre appareil du même réseau Wi-Fi (iPad, téléphone)
    for (const list of Object.values(networkInterfaces())) {
      for (const net of list) {
        if (net.family === 'IPv4' && !net.internal) console.log(`Sur le réseau local : http://${net.address}:${port}`);
      }
    }
  }
});
