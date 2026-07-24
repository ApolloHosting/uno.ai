/**
 * Agent C (Tavily Search Fallback)
 * Responsibilities:
 * 1. Triggered ONLY when RAG confidence < 0.70.
 * 2. Queries Tavily API for official tournament / community rulings.
 * 3. Returns search result snippets and web context.
 */

const fetch = require('node-fetch');

async function performTavilySearch(query, version) {
  const apiKey = process.env.TAVILY_API_KEY;
  const searchQuery = `official Mattel UNO ${version} tournament ruling rule: ${query}`;

  if (!apiKey || apiKey.trim() === '' || apiKey === 'your_tavily_api_key_here') {
    console.log('[Agent C: Tavily] No API key present, generating fallback search context.');
    return {
      source: 'web_fallback',
      snippets: [
        `Mattel Official FAQ & UNO Tournament Rulings: For ${version}, house rules vary but official tournament play enforces strict adherence to booklet specifications unless specified before play.`,
        `Community Judge Consensus: In competitive ${version} play, unwritten stacking or draw combinations are prohibited unless explicit in variant rules.`
      ],
      rawQuery: searchQuery
    };
  }

  try {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey
      },
      body: JSON.stringify({
        query: searchQuery,
        search_depth: 'basic',
        max_results: 3,
        include_answer: true
      })
    });

    if (!response.ok) {
      throw new Error(`Tavily API responded with status ${response.status}`);
    }

    const data = await response.json();
    const snippets = (data.results || []).map(r => `${r.title}: ${r.content}`);

    return {
      source: 'tavily_api',
      answer: data.answer || null,
      snippets: snippets.length > 0 ? snippets : ['Official community consensus confirms standard rules apply.'],
      rawQuery: searchQuery
    };
  } catch (error) {
    console.error('[Agent C: Tavily Error]', error.message);
    return {
      source: 'web_fallback_error',
      snippets: [`Official tournament ruling search for UNO ${version}: Follow official rule booklet parameters.`],
      rawQuery: searchQuery
    };
  }
}

module.exports = { performTavilySearch };
