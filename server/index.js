require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');

const { routeQuery } = require('./agents/router');
const { searchRules } = require('./agents/ragEngine');
const { performTavilySearch } = require('./agents/tavilySearch');
const { synthesizeAnswer } = require('./agents/synthesizer');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust reverse proxy (for HTTPS enforcement behind Cloudflare / Heroku / AWS / Vercel)
app.enable('trust proxy');

// -------------------------------------------------------------------
// 1. SECURITY & HTTPS ENFORCEMENT MIDDLEWARE
// -------------------------------------------------------------------

// Force HTTPS in production when behind a proxy
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production' && req.headers['x-forwarded-proto'] && req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
});

// Set Security HTTP Headers (Helmet-equivalent)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://openrouter.ai https://api.tavily.com;"
  );
  next();
});

// Explicitly Block Direct Access to Sensitive Files (.env, .git, package.json, etc.)
app.use((req, res, next) => {
  const normalizedPath = req.path.toLowerCase();
  if (
    normalizedPath.includes('.env') ||
    normalizedPath.includes('.git') ||
    normalizedPath.includes('package.json') ||
    normalizedPath.includes('package-lock.json') ||
    normalizedPath.includes('node_modules') ||
    (normalizedPath.startsWith('/.') && !normalizedPath.startsWith('/.well-known'))
  ) {
    console.warn(`[Security Block] Forbidden attempt to access sensitive route: ${req.path} from IP ${req.ip}`);
    return res.status(403).json({ error: 'Access Denied: Sensitive route is protected.' });
  }
  next();
});

// CORS Configuration
const allowedOrigin = process.env.ALLOWED_ORIGIN || '*';
app.use(cors({ origin: allowedOrigin, methods: ['GET', 'POST'] }));

// Body Parser with strict 10kb limit to prevent payload flooding
app.use(express.json({ limit: '10kb' }));

// Rate limiters: 30 requests per minute for API endpoints per IP
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many referee requests. Please slow down.' }
});
app.use('/api/', apiLimiter);

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

/**
 * GET /api/health
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'uno.ai Referee Pipeline',
    timestamp: new Date().toISOString(),
    envConfigured: {
      openrouter: Boolean(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY !== 'your_openrouter_api_key_here'),
      tavily: Boolean(process.env.TAVILY_API_KEY && process.env.TAVILY_API_KEY !== 'your_tavily_api_key_here'),
      model: process.env.NEMOTRON_MODEL || 'nvidia/nemotron-nano-9b-v2:free'
    }
  });
});

/**
 * POST /api/chat
 * Primary Referee Query Pipeline (Agents A -> B -> C? -> D)
 */
app.post('/api/chat', async (req, res) => {
  const startTime = Date.now();

  try {
    const { query, version } = req.body;

    if (!query || typeof query !== 'string' || query.trim() === '') {
      return res.status(400).json({ error: 'Query parameter is required.' });
    }

    // -------------------------------------------------------------
    // AGENT A: Router & Sanitizer
    // -------------------------------------------------------------
    const agentAResult = routeQuery(query, version);

    // -------------------------------------------------------------
    // AGENT B: RAG Vector & Rule Engine Lookup
    // -------------------------------------------------------------
    const agentBResult = searchRules(agentAResult);

    // -------------------------------------------------------------
    // AGENT C: Tavily Fallback Web Search (Triggered IF confidence < 0.70)
    // -------------------------------------------------------------
    let agentCResult = null;
    const isTavilyTriggered = agentBResult.confidence < 0.70;

    if (isTavilyTriggered) {
      console.log(`[Pipeline] RAG Confidence ${agentBResult.confidence.toFixed(2)} < 0.70 -> Triggering Agent C (Tavily Search)`);
      agentCResult = await performTavilySearch(agentAResult.sanitizedQuery, agentBResult.version);
    } else {
      console.log(`[Pipeline] RAG Confidence ${agentBResult.confidence.toFixed(2)} >= 0.70 -> Using Local Rulebook Context`);
    }

    // -------------------------------------------------------------
    // AGENT D: Synthesizer (OpenRouter Nemotron 9B Call & Attribution)
    // -------------------------------------------------------------
    const agentDResult = await synthesizeAnswer({
      userQuery: agentAResult.sanitizedQuery,
      version: agentBResult.version,
      ragResult: agentBResult,
      tavilyResult: agentCResult
    });

    const executionTimeMs = Date.now() - startTime;

    // Send complete response with telemetry
    res.json({
      answer: agentDResult.answer,
      version: agentBResult.version,
      telemetry: {
        executionTimeMs,
        agentA: {
          sanitizedQuery: agentAResult.sanitizedQuery,
          detectedVersion: agentAResult.version,
          keywords: agentAResult.keywords
        },
        agentB: {
          confidence: agentBResult.confidence,
          matchedRuleTopic: agentBResult.matchedRule ? agentBResult.matchedRule.topic : null,
          ruleId: agentBResult.matchedRule ? agentBResult.matchedRule.id : null
        },
        agentC: {
          triggered: isTavilyTriggered,
          source: agentCResult ? agentCResult.source : 'bypassed'
        },
        agentD: {
          modelUsed: agentDResult.modelUsed,
          isRagSource: agentDResult.isRagSource
        }
      }
    });

  } catch (error) {
    console.error('[API /api/chat Exception]', error);
    res.status(500).json({
      error: 'An internal server error occurred while consulting the AI Referee.',
      details: error.message
    });
  }
});

/**
 * POST /api/scan
 * Camera Card Lens Scan Endpoint (Identifies scanned UNO card & returns instant ruling)
 */
app.post('/api/scan', async (req, res) => {
  const startTime = Date.now();

  try {
    const { version, cardHint } = req.body;
    const searchTarget = cardHint && typeof cardHint === 'string' && cardHint.trim() !== ''
      ? cardHint.trim()
      : 'Draw 4 Wild';

    const selectedVersion = version || 'Classic';
    console.log(`[Card Scanner] Processing Lens Scan for card "${searchTarget}" (Variant: ${selectedVersion})`);

    const agentAResult = routeQuery(searchTarget, selectedVersion);
    const agentBResult = searchRules(agentAResult);

    let agentCResult = null;
    if (agentBResult.confidence < 0.70) {
      agentCResult = await performTavilySearch(agentAResult.sanitizedQuery, agentBResult.version);
    }

    const agentDResult = await synthesizeAnswer({
      userQuery: `What does the ${searchTarget} card do in UNO ${selectedVersion}?`,
      version: agentBResult.version,
      ragResult: agentBResult,
      tavilyResult: agentCResult
    });

    const executionTimeMs = Date.now() - startTime;

    res.json({
      cardName: agentBResult.matchedRule ? agentBResult.matchedRule.topic : searchTarget,
      version: agentBResult.version,
      rule: agentBResult.matchedRule ? agentBResult.matchedRule.rule : 'Follow standard variant booklet rules.',
      officialQuote: agentBResult.matchedRule ? agentBResult.matchedRule.official_quote : null,
      answer: agentDResult.answer,
      confidence: agentBResult.confidence,
      executionTimeMs
    });

  } catch (error) {
    console.error('[API /api/scan Exception]', error);
    res.status(500).json({
      error: 'Failed to identify scanned card.',
      details: error.message
    });
  }
});

// Fallback to index.html for unknown GET requests
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Start listening if executed directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`  🎲 uno.ai Referee API Pipeline Server Running!  `);
    console.log(`  URL: http://localhost:${PORT}`);
    console.log(`  Health Check: http://localhost:${PORT}/api/health`);
    console.log(`====================================================`);
  });
}

module.exports = app;
