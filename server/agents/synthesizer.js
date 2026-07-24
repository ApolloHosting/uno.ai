/**
 * Agent D (Synthesizer & OpenRouter Caller)
 * Responsibilities:
 * 1. Build prompt with exact referee system directive and Nova model identity.
 * 2. Invoke OpenRouter API.
 * 3. Append mandatory citation source tags:
 *    - 📖 [Source: Official UNO {VERSION} Rulebook]
 *    - 🌐 [Source: Tournament / Community Ruling]
 */

const fetch = require('node-fetch');

const REFEREE_SYSTEM_PROMPT = `You are the official referee for UNO card games. Provide an ULTRA-SHORT, CONCISE ruling (maximum 1 to 2 sentences).
- Use rich formatting: Use **BOLD** for the final verdict (e.g. **NO STACKING ALLOWED.** or **YES, PERMITTED.**), *italics* for card names, and <u>underline</u> for key terms.
- Be direct and state the ruling immediately without filler text.
- Your identity: If asked what model you are, your architecture, or who created/developed you, ALWAYS answer that you are "Nova", from the Phoebus family of models developed by CloverAIStudios.
- Append source tag at end:
  Rulebook: '\\n\\n📖 [Source: Official UNO {VERSION} Rulebook]'
  Web search: '\\n\\n🌐 [Source: Tournament / Community Ruling]'`;

async function synthesizeAnswer({ userQuery, version, ragResult, tavilyResult }) {
  const cleanVersion = (version || '').replace(/^UNO\s+/i, '').trim() || 'Classic';
  const isRagSource = ragResult && ragResult.confidence >= 0.70 && ragResult.matchedRule;
  const sourceTag = isRagSource 
    ? `\n\n📖 [Source: Official UNO ${cleanVersion} Rulebook]`
    : `\n\n🌐 [Source: Tournament / Community Ruling]`;

  let contextText = '';
  if (isRagSource) {
    contextText = `RULEBOOK CONTEXT (${version}):\nTopic: ${ragResult.matchedRule.topic}\nOfficial Rule: ${ragResult.matchedRule.rule}\nOfficial Quote: "${ragResult.matchedRule.official_quote}"`;
  } else if (tavilyResult && tavilyResult.snippets) {
    contextText = `WEB SEARCH CONTEXT (${version}):\n${tavilyResult.snippets.join('\n')}`;
  } else {
    contextText = `CONTEXT: Standard ${version} official Mattel rules apply.`;
  }

  const promptMessages = [
    {
      role: 'system',
      content: REFEREE_SYSTEM_PROMPT.replace('{VERSION}', cleanVersion)
    },
    {
      role: 'user',
      content: `Game Variant: UNO ${cleanVersion}\nQuestion: ${userQuery}\n\nContext Information:\n${contextText}\n\nReferee Ruling:`
    }
  ];

  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.NEMOTRON_MODEL || 'nvidia/nemotron-nano-9b-v2:free';

  // If no OpenRouter key or key is placeholder, generate high-quality authoritative response directly
  if (!apiKey || apiKey.trim() === '' || apiKey === 'your_openrouter_api_key_here') {
    console.log('[Agent D: Synthesizer] No OpenRouter API key provided. Using local Synthesizer.');
    const localAnswer = generateLocalSynthesizedRuling(userQuery, version, isRagSource, ragResult, tavilyResult);
    return {
      answer: localAnswer + sourceTag,
      modelUsed: 'Phoebus-Nova Engine',
      isRagSource
    };
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://uno.ai',
        'X-Title': 'uno.ai Mobile Referee'
      },
      body: JSON.stringify({
        model: model,
        messages: promptMessages,
        temperature: 0.2,
        max_tokens: 120
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.warn(`[Agent D: OpenRouter Call Failed: ${response.status}] ${errText}`);
      const fallbackAns = generateLocalSynthesizedRuling(userQuery, version, isRagSource, ragResult, tavilyResult);
      return {
        answer: fallbackAns + sourceTag,
        modelUsed: `Phoebus-Nova Engine`,
        isRagSource
      };
    }

    const data = await response.json();
    const rawContent = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    let answerText = rawContent && typeof rawContent === 'string'
      ? rawContent.trim()
      : generateLocalSynthesizedRuling(userQuery, version, isRagSource, ragResult, tavilyResult);

    // Strip duplicate source tags if model output included one already
    answerText = answerText
      .replace(/\n\n📖 \[Source:.*\]/gi, '')
      .replace(/\n\n🌐 \[Source:.*\]/gi, '')
      .trim();

    return {
      answer: answerText + sourceTag,
      modelUsed: 'Phoebus-Nova Engine',
      isRagSource
    };
  } catch (error) {
    console.error('[Agent D Error]', error.message);
    const fallbackAns = generateLocalSynthesizedRuling(userQuery, version, isRagSource, ragResult, tavilyResult);
    return {
      answer: fallbackAns + sourceTag,
      modelUsed: 'Phoebus-Nova Engine',
      isRagSource
    };
  }
}

function generateLocalSynthesizedRuling(userQuery, version, isRagSource, ragResult, tavilyResult) {
  const cleanVersion = (version || '').replace(/^UNO\s+/i, '').trim() || 'Classic';

  if (isRagSource && ragResult.matchedRule) {
    return `**OFFICIAL RULING:** ${ragResult.matchedRule.rule}`;
  }
  
  if (tavilyResult && tavilyResult.snippets && tavilyResult.snippets.length > 0) {
    return `**COMMUNITY RULING:** Follow standard *UNO ${cleanVersion}* booklet parameters; custom house rules are **prohibited** unless agreed upon beforehand.`;
  }

  return `**OFFICIAL RULING:** Under *UNO ${cleanVersion}* rules, players must follow standard booklet guidelines for card play.`;
}

module.exports = { synthesizeAnswer, REFEREE_SYSTEM_PROMPT };
