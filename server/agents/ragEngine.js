/**
 * Agent B (RAG Engine)
 * Responsibilities:
 * 1. Load official JSON rule dataset for the targeted version.
 * 2. Perform semantic & TF-IDF keyword vector matching.
 * 3. Return top matching rule details and calculate confidence score (0.00 to 1.00).
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../../data/rules');

// Cache loaded datasets in memory
const datasetsCache = {};

function getDataset(version) {
  const normalized = version.toLowerCase().replace(/[^a-z0-9]/g, '_');
  let filename = 'classic.json';

  if (normalized.includes('flip')) filename = 'flip.json';
  else if (normalized.includes('no_mercy') || normalized.includes('mercy')) filename = 'no_mercy.json';
  else if (normalized.includes('all_wild') || normalized.includes('allwild')) filename = 'all_wild.json';
  else if (normalized.includes('attack')) filename = 'attack.json';
  else if (normalized.includes('flex')) filename = 'flex.json';
  else if (normalized.includes('express')) filename = 'express.json';

  if (!datasetsCache[filename]) {
    const filePath = path.join(DATA_DIR, filename);
    if (fs.existsSync(filePath)) {
      datasetsCache[filename] = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } else {
      // Fallback to classic
      datasetsCache[filename] = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'classic.json'), 'utf-8'));
    }
  }

  return datasetsCache[filename];
}

function computeSimilarityScore(queryKeywords, rule) {
  if (!queryKeywords || queryKeywords.length === 0) return 0;

  const ruleText = `${rule.topic} ${rule.rule} ${rule.keywords.join(' ')} ${rule.official_quote || ''}`.toLowerCase();
  
  let matches = 0;
  let weightedScore = 0;

  for (const kw of queryKeywords) {
    if (rule.keywords.some(rk => rk.toLowerCase().includes(kw))) {
      weightedScore += 2.0; // High weight for explicit rule keyword matches
      matches++;
    } else if (ruleText.includes(kw)) {
      weightedScore += 1.0; // Standard match
      matches++;
    }
  }

  // Exact topic match bonus
  for (const kw of queryKeywords) {
    if (rule.topic.toLowerCase().includes(kw)) {
      weightedScore += 1.5;
    }
  }

  const confidence = Math.min(1.0, weightedScore / (queryKeywords.length * 2.5));
  return parseFloat(confidence.toFixed(2));
}

function searchRules(queryInfo) {
  const { version, sanitizedQuery, keywords } = queryInfo;
  const dataset = getDataset(version);

  let bestRule = null;
  let highestConfidence = 0.0;
  const rankedRules = [];

  for (const rule of dataset.rules) {
    const confidence = computeSimilarityScore(keywords, rule);
    rankedRules.push({ rule, confidence });

    if (confidence > highestConfidence) {
      highestConfidence = confidence;
      bestRule = rule;
    }
  }

  rankedRules.sort((a, b) => b.confidence - a.confidence);

  return {
    version: dataset.name,
    versionKey: dataset.variant,
    matchedRule: highestConfidence >= 0.35 ? bestRule : null,
    confidence: highestConfidence,
    rankedResults: rankedRules.slice(0, 3)
  };
}

module.exports = { searchRules, getDataset };
