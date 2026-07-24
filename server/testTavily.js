/**
 * Test script for Agent C (Tavily Search Engine)
 * Tests both API call execution (if key present) and graceful fallback behavior.
 */
require('dotenv').config();
const { performTavilySearch } = require('./agents/tavilySearch');

async function testTavily() {
  console.log('--- TESTING AGENT C (TAVILY SEARCH ENFACING) ---');
  const apiKey = process.env.TAVILY_API_KEY;
  console.log(`Tavily API Key Present? ${apiKey && apiKey.trim() !== '' ? 'YES (' + apiKey.substring(0, 8) + '...)' : 'NO (Using fallback mode)'}`);

  const testQuery = "What is the official Mattel tournament ruling on card swapping?";
  const version = "No Mercy";

  console.log(`Executing Tavily search for: "${testQuery}" (Variant: ${version})...`);
  const result = await performTavilySearch(testQuery, version);

  console.log('\n--- SEARCH RESULT ---');
  console.log('Source:', result.source);
  console.log('Snippets count:', result.snippets.length);
  console.log('Sample Snippet:\n', result.snippets[0]);
  console.log('--- TEST FINISHED ---');
}

testTavily();
