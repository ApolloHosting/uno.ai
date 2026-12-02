require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ------------------------------------------------------------------
// Models (verified against OpenRouter's public models list, 2 Dec 2026)
// - Chat: text-only model from env NEMOTRON_MODEL, default below.
//   The model Apollo originally named, nvidia/nemotron-3-super-120b-a12b:free,
//   is NOT on OpenRouter any more (checked 2 Dec 2026) — only the paid
//   version is listed. The flagship free replacement,
//   nvidia/nemotron-3-ultra-550b-a55b:free, is the top free model
//   everyone uses, so it is deliberately NOT the default — Apollo
//   avoids the crowded top free models. Default is the same Nemotron
//   family but smaller/faster and far less hammered. The env var on
//   Vercel is the source of truth.
// - Scan: vision model, free, image input.
//   google/gemma-4-26b-a4b-it:free is the primary (Dec 2026): the
//   Nemotron vision model (nvidia/nemotron-3.5-super-vl:free) failed
//   live testing — it returned no usable identification for two clear
//   card photos. Gemma-4-31b is the backup. NOT the Lyria entries
//   (music models) and NOT openrouter/free (routes unpredictably).
// ------------------------------------------------------------------
const CHAT_MODEL = process.env.NEMOTRON_MODEL || 'nvidia/nemotron-3.5-lightning:free';
const VISION_MODEL = process.env.UNO_VISION_MODEL || 'google/gemma-4-26b-a4b-it:free';
// Free vision models get rate-limited upstream when everyone uses them
// (Dec 2026: gemma-4-26b hit a 429 on the first live scan test, and the
// Nemotron VL model returned no usable identification for two clear
// card photos). So the scan tries each model in turn until one
// identifies a card — a crowded model no longer breaks the feature.
// The env var is the primary; the rest are fallbacks across providers.
const VISION_MODELS = [...new Set([
  VISION_MODEL,
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3.5-super-vl:free',
])];
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

// ------------------------------------------------------------------
// Version data (single source of truth, shared with the frontend)
// ------------------------------------------------------------------
const DATA_PATH = path.join(__dirname, '..', 'public', 'data', 'versions.json');
let VERSIONS = [];
try {
  VERSIONS = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')).versions || [];
} catch (e) {
  console.error('[uno.ai] Could not load versions.json:', e.message);
}
const VERSION_BY_ID = new Map(VERSIONS.map((v) => [v.id, v]));

// Number-card ranges per version, from the researched rulebooks.
// Standard 108/112-card decks are 0-9 unless the rulebook says
// otherwise. Exceptions recorded here, not guessed at runtime:
// Flip / Blast / Power Grab have no 0s; Junior tops out at 8;
// Golf at 6; DOS has no 2 (1,3-10); Quatro is tiles 0-5;
// Stacko is blocks 1-4; ONO 99 is 0-10; All Wild has no numbers.
const NUMBER_RANGES = {
  'uno-classic': [0, 9],
  'uno-flip': [1, 9],
  'uno-no-mercy': [0, 9],
  'uno-flex': [0, 9],
  'uno-all-wild': null, // no number cards at all
  'uno-remix': [0, 9],
  'uno-teams': [0, 9],
  'uno-party': [0, 9],
  'uno-dare': [0, 9],
  'uno-attack': [0, 9],
  'uno-triple-play': [0, 9],
  'uno-spin': [0, 9],
  'uno-flash': [0, 9],
  'uno-blast': [1, 9],
  'uno-power-grab': [1, 9],
  'uno-roboto': [0, 9],
  'uno-stacko': [1, 4],
  'uno-quatro': [0, 5],
  'uno-h2o': [0, 9],
  'uno-junior': [0, 8],
  'uno-coloradd': [0, 9],
  'dos': 'DOS', // 1, 3-10, no 2
  'ono-99': [0, 10],
  'uno-golf': [0, 6],
  'liars-uno': [0, 9],
};

// ------------------------------------------------------------------
// Security & hardening (carried over from the previous server)
// ------------------------------------------------------------------
app.set('trust proxy', 1); // trust only the first proxy hop (Vercel) — keeps rate limiting honest

app.use((req, res, next) => {
  if (
    process.env.NODE_ENV === 'production' &&
    req.headers['x-forwarded-proto'] &&
    req.headers['x-forwarded-proto'] !== 'https'
  ) {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self';"
  );
  next();
});

// Block direct access to sensitive files/routes.
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (
    p.includes('.env') ||
    p.includes('.git') ||
    p.includes('package.json') ||
    p.includes('package-lock.json') ||
    p.includes('node_modules') ||
    (p.startsWith('/.') && !p.startsWith('/.well-known'))
  ) {
    console.warn(`[Security Block] Forbidden route: ${req.path} from ${req.ip}`);
    return res.status(403).json({ error: 'Access denied.' });
  }
  next();
});

const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
app.use(cors({ origin: allowedOrigin, methods: ['GET', 'POST'] }));

// Rate limit: 30 requests per minute per IP on API routes.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many requests. Please slow down and try again in a minute.' },
});
app.use('/api/', apiLimiter);

// Body parsing: 10kb default; the scan route gets its own 2mb limit,
// so /api/scan must skip the default parser or large photos would be
// rejected at 10kb before the route's parser ever runs.
app.use((req, res, next) => {
  if (req.path === '/api/scan') return next();
  express.json({ limit: '10kb' })(req, res, next);
});

// Serve the static frontend (local dev; Vercel serves public/ itself).
app.use(express.static(path.join(__dirname, '..', 'public')));

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function keyConfigured() {
  const k = process.env.OPENROUTER_API_KEY;
  return Boolean(k && k !== 'your_openrouter_api_key_here');
}

function missingKeyError(res) {
  return res.status(503).json({
    error:
      'The AI is not set up yet — no API key is configured on the server. The app owner needs to add the OpenRouter key in the server settings.',
  });
}

async function callOpenRouter({ model, messages, maxTokens }) {
  const resp = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://use-unoai.vercel.app',
      'X-Title': 'uno.ai collector',
    },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens || 800 }),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    const err = new Error(`OpenRouter ${resp.status}: ${text.slice(0, 300)}`);
    err.status = resp.status;
    throw err;
  }
  const data = await resp.json();
  // Some providers return message.content as an array of content parts
  // (e.g. [{type:'text', text:'...'}]) instead of a plain string.
  // Treating that as empty made every vision model look like it saw
  // nothing — normalize it to text here.
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = '';
  if (msg) {
    if (typeof msg.content === 'string') content = msg.content;
    else if (Array.isArray(msg.content)) content = msg.content.map((p) => (p && p.text) || '').join('');
  }
  return content;
}

function extractJsonObject(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/```json|```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (e) {
    return null;
  }
}

function sentencesContaining(text, phrase) {
  if (!text || !phrase) return [];
  const lower = text.toLowerCase();
  const needle = phrase.toLowerCase();
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.toLowerCase().includes(needle) && s.length < 400);
}

// ------------------------------------------------------------------
// GET /api/health
// ------------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'uno.ai collector',
    timestamp: new Date().toISOString(),
    versions: VERSIONS.length,
    envConfigured: {
      openrouter: keyConfigured(),
      model: CHAT_MODEL,
      visionModel: VISION_MODEL,
    },
  });
});

// ------------------------------------------------------------------
// POST /api/chat — rules chatbot, grounded in one version's rulebook
// ------------------------------------------------------------------
app.post('/api/chat', async (req, res) => {
  try {
    const { version, question } = req.body || {};
    if (!question || typeof question !== 'string' || question.trim() === '') {
      return res.status(400).json({ error: 'Please type a question first.' });
    }
    const v = VERSION_BY_ID.get(version) || VERSION_BY_ID.get('uno-classic');
    if (!keyConfigured()) return missingKeyError(res);

    const system = [
      `You are the rules helper for the UNO collector app. The user is asking about ${v.name} (${v.year}).`,
      `Answer ONLY from the rulebook text below. If the rulebook does not cover the question, say so plainly instead of guessing.`,
      `Name the edition when it matters (some versions have different editions with different rules).`,
      `Keep answers short and plain. No made-up rules, no made-up card counts.`,
      `What makes this version different: ${v.difference}`,
      v.notes ? `Edition note: ${v.notes}` : '',
      `Rulebook: ${v.rulebook}`,
    ].join('\n\n');

    const answer = await callOpenRouter({
      model: CHAT_MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question.trim().slice(0, 1000) },
      ],
      maxTokens: 700,
    });

    res.json({ answer: answer || 'No answer came back — please try again.', version: v.id, model: CHAT_MODEL });
  } catch (e) {
    console.error('[API /api/chat]', e.message);
    res.status(502).json({ error: 'The AI could not answer right now. Please try again.' });
  }
});

// ------------------------------------------------------------------
// POST /api/scan — REAL camera scan via a vision model
// Body: { image: "data:image/jpeg;base64,...", version?: "uno-classic" }
// 2mb limit on this route only. The photo is never stored or logged.
// ------------------------------------------------------------------
const scanJson = express.json({ limit: '2mb' });

function matchVersionsForCard({ colour, value, cardType }) {
  const valueLower = String(value || '').toLowerCase().trim();
  const matched = [];

  if (cardType === 'number') {
    const n = parseInt(valueLower, 10);
    if (Number.isNaN(n)) return matched;
    for (const v of VERSIONS) {
      const range = NUMBER_RANGES[v.id];
      if (range === null) continue; // no number cards (All Wild)
      if (range === 'DOS') {
        if (n >= 1 && n <= 10 && n !== 2) matched.push(v.id);
        continue;
      }
      if (Array.isArray(range) && n >= range[0] && n <= range[1]) matched.push(v.id);
    }
    return matched;
  }

  // Action / wild cards: grounded keyword search across each version's
  // rulebook + difference text. Case-SENSITIVE on purpose: the rulebooks
  // use lowercase verbs ("flip the top card", "discard all four") and
  // capitalised card names ("Flip", "Discard All"). Lowercasing the
  // search would match the verbs and return nearly every version.
  const phrases = cardPhrases(value);
  for (const v of VERSIONS) {
    const hay = `${v.rulebook} ${v.difference}`;
    if (phrases.some((p) => p && hay.includes(p))) matched.push(v.id);
  }
  return matched;
}

// Title-case a card name and add number word/digit variants
// ("Draw Four" <-> "Draw 4") so the vision model's wording still matches.
const NUM_WORDS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const NUM_DIGITS = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten' };
function cardPhrases(value) {
  const titled = String(value || '').trim().replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  const out = new Set([titled]);
  for (const [word, digit] of Object.entries(NUM_WORDS)) {
    const w = word[0].toUpperCase() + word.slice(1);
    if (titled.includes(w)) out.add(titled.replace(w, digit));
  }
  for (const [digit, word] of Object.entries(NUM_DIGITS)) {
    if (titled.includes(digit)) out.add(titled.replace(digit, word));
  }
  return [...out];
}

function ruleForCard(versionId, phrase) {
  const v = VERSION_BY_ID.get(versionId);
  if (!v) return '';
  const hits = sentencesContaining(v.rulebook, phrase);
  if (hits.length) return hits.slice(0, 2).join(' ');
  return v.difference || '';
}

app.post('/api/scan', scanJson, async (req, res) => {
  try {
    const { image, version } = req.body || {};
    if (!image || typeof image !== 'string' || !image.startsWith('data:image/')) {
      return res.status(400).json({ error: 'No photo was sent. Take a photo of a UNO card and try again.' });
    }
    if (image.length > 2_500_000) {
      return res.status(413).json({ error: 'That photo is too large. Try again — the app shrinks photos before sending.' });
    }
    if (!keyConfigured()) return missingKeyError(res);

    const prompt = [
      'Look at this photo. Identify the UNO card shown, if any.',
      'Reply with ONLY a JSON object, no other text:',
      '{"visible": true/false, "colour": "red|yellow|green|blue|wild|none", "value": "the number or card name, e.g. 7, Skip, Reverse, Draw Two, Draw Four, Wild, Flip, Discard All", "cardType": "number|action|wild", "certain": true/false}',
      'Rules: if no UNO card is clearly visible, set visible=false and certain=false. If you can see a card but cannot read it clearly, say so with certain=false — never guess a number or colour. A card lying face down or half out of frame is not clearly visible. A black card IS a UNO card: one showing the four colours is a Wild (colour "wild"), and one that also shows +4 in the corners is a Wild Draw Four (colour "wild", value "Draw Four"). Do not call a black card invisible.',
    ].join('\n');

    // Try each vision model in turn until one identifies a card.
    // A model that is rate-limited (429), returns unusable output, or
    // wrongly says no card is visible does not end the scan — the
    // next model gets a try. Only when every model fails do we say
    // the card is not visible.
    let identified = null;
    let modelUsed = null;
    let lastError = null;
    for (const model of VISION_MODELS) {
      try {
        const raw = await callOpenRouter({
          model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: image.slice(0, 2_000_000) } },
              ],
            },
          ],
          maxTokens: 300,
        });
        const parsed = extractJsonObject(raw);
        if (parsed && parsed.visible !== false && (parsed.colour || parsed.value)) {
          identified = parsed;
          modelUsed = model;
          break;
        }
        lastError = new Error('no usable identification from ' + model);
      } catch (e) {
        lastError = e;
      }
    }

    if (!identified) {
      if (lastError) console.error('[API /api/scan]', lastError.message);
      return res.json({
        cardName: null,
        colour: null,
        value: null,
        rule: '',
        versions: [],
        certain: false,
        message: 'No UNO card is clearly visible in that photo. Hold the card flat, in good light, and fill the frame with it.',
      });
    }

    const colour = String(identified.colour || 'none').toLowerCase();
    const value = String(identified.value || '').trim();
    const cardType = identified.cardType === 'number' ? 'number' : (colour === 'wild' || /wild/i.test(value) ? 'wild' : 'action');
    const certain = identified.certain === true;

    const cardName = colour === 'wild' || /wild/i.test(value)
      ? value
      : `${colour ? colour[0].toUpperCase() + colour.slice(1) : ''} ${value}`.trim();

    let matchedIds = matchVersionsForCard({ colour, value, cardType });

    // Prefer the version the user picked, if it is in the match list.
    let primaryId = null;
    if (version && matchedIds.includes(version)) primaryId = version;
    if (!primaryId && matchedIds.length) primaryId = matchedIds[0];

    const phrase = cardType === 'number' ? 'number' : value.toLowerCase();
    const rule = primaryId ? ruleForCard(primaryId, phrase) : '';

    res.json({
      cardName: cardName || null,
      colour: colour === 'none' ? null : colour,
      value: value || null,
      rule,
      versions: matchedIds,
      certain,
      model: modelUsed,
      message: certain
        ? ''
        : 'This is my best read of the photo, but it is not certain — check the card yourself before trusting it.',
    });
  } catch (e) {
    console.error('[API /api/scan]', e.message);
    res.status(502).json({ error: 'The scan could not be read right now. Please try again.' });
  }
});

// JSON body errors (too large / malformed) as clean JSON, not HTML.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That request was too large. Photos are shrunk before sending — please try again.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'That request was not valid JSON.' });
  }
  return next(err);
});

// Fallback: unknown API routes get JSON, not HTML.
app.use('/api/', (req, res) => res.status(404).json({ error: 'Unknown API route.' }));

// Fallback to index.html for unknown GET requests (local dev SPA feel).
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

module.exports = app;
// Test-only exports so the card matcher can be verified without a live key.
module.exports._test = { matchVersionsForCard, ruleForCard, cardPhrases };
