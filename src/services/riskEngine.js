const config = require('../../config.json');
const usernameAnalyzer = require('./usernameAnalyzer');
const avatarModeration = require('./avatarModeration');

/**
 * Risk Scoring Engine
 * Combines all risk signals into a weighted score and determines quarantine action.
 */

/**
 * Check if account is younger than the configured threshold.
 */
function checkAccountAge(createdAt) {
  const thresholdMs = config.accountAgeThresholdDays * 24 * 60 * 60 * 1000;
  return (Date.now() - createdAt.getTime()) < thresholdMs;
}

/**
 * Calculate days since account creation.
 */
function getAccountAgeDays(createdAt) {
  return Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Run full risk evaluation on a user profile.
 * @param {Object} profile - { username, displayName, nickname, avatarUrl, createdAt }
 * @returns {Promise<Object>} Risk assessment with score, breakdown, flags, and quarantine decision
 */
async function evaluateRisk(profile) {
  let score = 0;
  const breakdown = {};
  const flags = [];

  // 1. Account Age
  if (checkAccountAge(profile.createdAt)) {
    const penalty = config.scoring.accountTooYoung;
    score += penalty;
    breakdown.accountAge = penalty;
    flags.push(`Account is only ${getAccountAgeDays(profile.createdAt)} days old (threshold: ${config.accountAgeThresholdDays} days)`);
  } else {
    breakdown.accountAge = 0;
  }

  // 2. Username / Display Name / Nickname Analysis
  const nameResult = usernameAnalyzer.analyzeUser({
    username: profile.username,
    displayName: profile.displayName,
    nickname: profile.nickname
  });

  if (nameResult.flagged) {
    score += nameResult.score;
    breakdown.username = nameResult.score;
    flags.push(...nameResult.summary);
  } else {
    breakdown.username = 0;
  }

  // 3. Avatar Moderation
  let avatarResult = null;
  try {
    avatarResult = await avatarModeration.checkAvatar(profile.avatarUrl);

    if (avatarResult.flagged) {
      if (avatarResult.isFallback) {
        // API failed or not configured — apply smaller penalty
        score += config.scoring.apiFallbackPenalty;
        breakdown.avatar = config.scoring.apiFallbackPenalty;
        flags.push(`Avatar check inconclusive (${avatarResult.reason}) — fallback penalty applied`);
      } else {
        // Real API flag
        score += config.scoring.avatarFlagged;
        breakdown.avatar = config.scoring.avatarFlagged;
        const categories = Object.entries(avatarResult.categories || {})
          .filter(([, v]) => v)
          .map(([k]) => k)
          .join(', ');
        flags.push(`Avatar flagged by AI: ${categories || 'inappropriate content'}`);
      }
    } else {
      breakdown.avatar = 0;
    }
  } catch (error) {
    console.error(`[RISK ENGINE] Avatar check error: ${error.message}`);
    score += config.scoring.apiFallbackPenalty;
    breakdown.avatar = config.scoring.apiFallbackPenalty;
    flags.push('Avatar moderation failed — fallback penalty applied');
  }

  const shouldQuarantine = score >= config.scoring.actionTrigger;

  return {
    score,
    breakdown,
    flags,
    shouldQuarantine,
    avatarResult,
    nameResult,
    threshold: config.scoring.actionTrigger
  };
}

module.exports = { evaluateRisk, checkAccountAge, getAccountAgeDays };
