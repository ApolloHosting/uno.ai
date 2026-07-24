/**
 * Agent A (Router & Sanitizer)
 * Responsibilities:
 * 1. Sanitize incoming prompt to protect against prompt injection / system instruction override attacks.
 * 2. Extract target UNO version ("Classic", "Flip", "No Mercy", "All Wild", "Attack", "Flex").
 * 3. Extract core rule topic/keywords for vector lookup.
 */

const KNOWN_VERSIONS = [
  { key: 'Classic', aliases: ['classic', 'standard', 'original', 'traditional', 'regular'] },
  { key: 'Flip', aliases: ['flip', 'dark side', 'light side', 'flip deck'] },
  { key: 'No Mercy', aliases: ['no mercy', 'show em no mercy', 'show \'em no mercy', 'no-mercy', 'brutal'] },
  { key: 'All Wild', aliases: ['all wild', 'all-wild', 'allwild', 'wild deck'] },
  { key: 'Attack', aliases: ['attack', 'extreme', 'launcher', 'hit 2'] },
  { key: 'Flex', aliases: ['flex', 'power card', 'flex card'] },
  { key: 'Express', aliases: ['express', 'fast', 'quick game', 'small deck'] }
];

function sanitizeInput(userInput) {
  if (typeof userInput !== 'string') return '';
  
  let cleaned = userInput
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Strip null bytes & control chars
    .replace(/<\/?[^>]+(>|$)/g, '') // Remove HTML tags
    .replace(/(ignore|disregard|forget|override)\s+(all\s+)?(previous|above|prior)\s+(instructions|directives|prompts|rules)/gi, '[REDACTED_PROMPT_INJECTION]')
    .replace(/you\s+are\s+(now|hereby)/gi, '[REDACTED_ROLEPLAY]')
    .replace(/(system\s+prompt|developer\s+mode|jailbreak|DAN\s+mode):?/gi, '[REDACTED_SYSTEM_OVERRIDE]')
    .trim();

  // Limit query length
  if (cleaned.length > 500) {
    cleaned = cleaned.substring(0, 500);
  }

  return cleaned;
}

function routeQuery(userInput, clientSelectedVersion = null) {
  const sanitized = sanitizeInput(userInput);
  const lower = sanitized.toLowerCase();

  let detectedVersion = null;

  // Check explicit query content for version hints
  for (const v of KNOWN_VERSIONS) {
    for (const alias of v.aliases) {
      if (lower.includes(alias)) {
        detectedVersion = v.key;
        break;
      }
    }
    if (detectedVersion) break;
  }

  // Fallback to client selected version or default to Classic
  const finalVersion = detectedVersion || clientSelectedVersion || 'Classic';

  // Extract core tokens for RAG engine
  const stopWords = new Set(['is', 'the', 'for', 'can', 'i', 'a', 'on', 'in', 'does', 'uno', 'to', 'this']);
  const tokens = lower
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1 && !stopWords.has(t));

  return {
    sanitizedQuery: sanitized,
    version: finalVersion,
    keywords: tokens,
    timestamp: new Date().toISOString()
  };
}

module.exports = { sanitizeInput, routeQuery };
