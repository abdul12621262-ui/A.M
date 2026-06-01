const config = require('../../config.json');

const patterns = config.usernamePatterns || {};
const LINK_REGEX = new RegExp(patterns.linkRegex || '(https?:\\/\\/|discord\\.gg\\/)', 'i');
const SPAM_REGEX = new RegExp(patterns.spamRegex || '^[a-z]{1,3}[0-9]{4,}$', 'i');
const OBFUSCATION_REGEX = new RegExp(patterns.obfuscationRegex || '([a-zA-Z]\\s){3,}');
const INVITE_REGEX = new RegExp(patterns.inviteRegex || '(discord\\.gg)\\/[a-zA-Z0-9]+', 'i');
const EXCESSIVE_NUMBERS = /\d{5,}/;
const EXCESSIVE_SPECIAL = /[^a-zA-Z0-9\s]{4,}/;
const ZALGO = /[\u0300-\u036f\u0489]{3,}/;
const IMPERSONATION = /\b(admin|mod(erator)?|staff|owner|support|helper|dev(eloper)?)\b/i;

function analyzeName(name, source) {
  if (!name) return { flagged: false, flags: [], score: 0 };
  const flags = [];
  let score = 0;
  const lower = name.toLowerCase().trim();

  for (const kw of config.keywords.sexual) {
    if (lower.includes(kw.toLowerCase())) {
      flags.push({ type: 'keyword_sexual', detail: `${source}: sexual keyword "${kw}"`, weight: config.scoring.suspiciousUsername });
      score += config.scoring.suspiciousUsername;
      break;
    }
  }
  for (const kw of config.keywords.scam) {
    if (lower.includes(kw.toLowerCase())) {
      flags.push({ type: 'keyword_scam', detail: `${source}: scam keyword "${kw}"`, weight: config.scoring.suspiciousUsername });
      score += config.scoring.suspiciousUsername;
      break;
    }
  }
  for (const kw of config.keywords.suspicious) {
    if (lower.includes(kw.toLowerCase())) {
      flags.push({ type: 'keyword_suspicious', detail: `${source}: suspicious "${kw}"`, weight: config.scoring.linkInUsername });
      score += config.scoring.linkInUsername;
      break;
    }
  }
  if (LINK_REGEX.test(name)) { flags.push({ type: 'link', detail: `${source}: contains URL`, weight: config.scoring.linkInUsername }); score += config.scoring.linkInUsername; }
  if (INVITE_REGEX.test(name)) { flags.push({ type: 'invite', detail: `${source}: Discord invite`, weight: config.scoring.linkInUsername }); score += config.scoring.linkInUsername; }
  if (OBFUSCATION_REGEX.test(name)) { flags.push({ type: 'obfuscation', detail: `${source}: obfuscated text`, weight: config.scoring.spamUsername }); score += config.scoring.spamUsername; }
  if (ZALGO.test(name)) { flags.push({ type: 'zalgo', detail: `${source}: zalgo text`, weight: config.scoring.spamUsername }); score += config.scoring.spamUsername; }
  if (SPAM_REGEX.test(lower)) { flags.push({ type: 'spam', detail: `${source}: spam pattern`, weight: config.scoring.spamUsername }); score += config.scoring.spamUsername; }
  if (EXCESSIVE_NUMBERS.test(name)) { flags.push({ type: 'numbers', detail: `${source}: excessive numbers`, weight: 2 }); score += 2; }
  if (EXCESSIVE_SPECIAL.test(name)) { flags.push({ type: 'special', detail: `${source}: excessive special chars`, weight: 2 }); score += 2; }
  if (IMPERSONATION.test(name)) { flags.push({ type: 'impersonation', detail: `${source}: staff impersonation`, weight: config.scoring.suspiciousUsername }); score += config.scoring.suspiciousUsername; }

  return { flagged: flags.length > 0, flags, score };
}

function analyzeUser({ username, displayName, nickname }) {
  const allFlags = [];
  let totalScore = 0;
  const seen = new Set();

  for (const { name, label } of [
    { name: username, label: 'username' },
    { name: displayName, label: 'displayName' },
    { name: nickname, label: 'nickname' }
  ]) {
    if (!name) continue;
    const result = analyzeName(name, label);
    for (const flag of result.flags) {
      if (!seen.has(flag.type)) {
        seen.add(flag.type);
        allFlags.push(flag);
        totalScore += flag.weight;
      }
    }
  }

  return { flagged: allFlags.length > 0, flags: allFlags, score: totalScore, summary: allFlags.map(f => f.detail) };
}

module.exports = { analyzeUser, analyzeName };
