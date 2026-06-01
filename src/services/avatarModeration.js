const axios = require('axios');
const config = require('../../config.json');
const database = require('./database');

/**
 * Avatar Moderation Service
 * 
 * Modular image moderation layer that supports swappable API providers.
 * Current implementation: Sightengine API
 * Fallback: Returns "suspicious" with penalty score on API failure.
 * 
 * Results are cached in the database to avoid repeated API calls.
 */

// ─── Provider Interface ──────────────────────────────────────────────────────

/**
 * Sightengine API provider for avatar moderation.
 * Detects: nudity, sexual content, violence, gore.
 * 
 * @param {string} imageUrl - URL of the image to moderate
 * @returns {Promise<Object>} Moderation result
 */
async function sightengineCheck(imageUrl) {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;

  if (!apiUser || !apiSecret) {
    return null; // No API configured — will use fallback
  }

  const response = await axios.get('https://api.sightengine.com/1.0/check.json', {
    params: {
      url: imageUrl,
      models: 'nudity-2.1,offensive,gore',
      api_user: apiUser,
      api_secret: apiSecret
    },
    timeout: 10000
  });

  const data = response.data;

  if (data.status !== 'success') {
    throw new Error(`Sightengine API returned status: ${data.status}`);
  }

  const thresholds = config.avatarModeration.thresholds;

  // Evaluate nudity
  const nsfwScore = Math.max(
    data.nudity?.sexual_activity || 0,
    data.nudity?.sexual_display || 0,
    data.nudity?.erotica || 0
  );
  const isNsfw = nsfwScore >= thresholds.nsfw;

  // Evaluate sexual content
  const sexualScore = Math.max(
    data.nudity?.sexual_activity || 0,
    data.nudity?.sexual_display || 0,
    data.nudity?.very_suggestive || 0
  );
  const isSexual = sexualScore >= thresholds.sexual;

  // Evaluate violence
  const violenceScore = Math.max(
    data.gore?.prob || 0,
    data.offensive?.prob || 0
  );
  const isViolent = violenceScore >= thresholds.violence;

  const flagged = isNsfw || isSexual || isViolent;

  return {
    safe: !flagged,
    flagged,
    provider: 'sightengine',
    scores: {
      nsfw: nsfwScore,
      sexual: sexualScore,
      violence: violenceScore
    },
    categories: {
      nsfw: isNsfw,
      sexual: isSexual,
      violence: isViolent
    },
    raw: data
  };
}

// ─── Retry Logic ─────────────────────────────────────────────────────────────

/**
 * Retry wrapper with exponential backoff.
 */
async function withRetry(fn, maxAttempts = 2, delayMs = 1000) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      console.warn(`[AVATAR MOD] Attempt ${attempt}/${maxAttempts} failed: ${error.message}`);

      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, delayMs * attempt));
      }
    }
  }

  throw lastError;
}

// ─── Main Check Function ─────────────────────────────────────────────────────

/**
 * Extract a stable hash from avatar URL for caching.
 * Discord avatar URLs contain the hash: https://cdn.discordapp.com/avatars/{id}/{hash}.png
 */
function extractAvatarHash(avatarUrl) {
  if (!avatarUrl) return null;

  // Try to extract Discord avatar hash
  const match = avatarUrl.match(/\/avatars\/\d+\/([a-f0-9]+)/);
  if (match) return match[1];

  // Try to extract from embed avatars
  const embedMatch = avatarUrl.match(/\/embed\/avatars\/(\d+)/);
  if (embedMatch) return `default_${embedMatch[1]}`;

  // Fallback: hash the entire URL
  let hash = 0;
  for (let i = 0; i < avatarUrl.length; i++) {
    const char = avatarUrl.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return `url_${Math.abs(hash).toString(16)}`;
}

/**
 * Check an avatar image for NSFW/inappropriate content.
 * 
 * Flow:
 * 1. Check cache first
 * 2. Try configured API provider
 * 3. On API failure → return suspicious with penalty
 * 4. Cache result for future lookups
 * 
 * @param {string} imageUrl - URL of the avatar image
 * @returns {Promise<Object>} Moderation result
 */
async function checkAvatar(imageUrl) {
  if (!imageUrl) {
    return createSafeResult('no_avatar');
  }

  if (!config.avatarModeration?.enabled) {
    return createSafeResult('moderation_disabled');
  }

  // Check cache
  const avatarHash = extractAvatarHash(imageUrl);
  if (avatarHash) {
    try {
      const cached = database.getCachedAvatar(avatarHash);
      if (cached) {
        console.log(`[AVATAR MOD] Cache hit for hash: ${avatarHash}`);
        return { ...cached, cached: true };
      }
    } catch (e) {
      // Cache read failed, continue with fresh check
    }
  }

  // Default avatar check (Discord defaults are always safe)
  if (imageUrl.includes('/embed/avatars/')) {
    const result = createSafeResult('default_avatar');
    cacheResult(avatarHash, result);
    return result;
  }

  // Try API provider with retry
  try {
    const retryConfig = config.avatarModeration;
    const result = await withRetry(
      () => sightengineCheck(imageUrl),
      retryConfig.retryAttempts || 2,
      retryConfig.retryDelayMs || 1000
    );

    if (result === null) {
      // No API configured — return suspicious with small penalty
      console.log('[AVATAR MOD] No API configured, applying fallback penalty');
      const fallbackResult = createFallbackResult('no_api_configured');
      cacheResult(avatarHash, fallbackResult);
      return fallbackResult;
    }

    // Cache successful result
    cacheResult(avatarHash, result);
    return result;

  } catch (error) {
    console.error(`[AVATAR MOD] API failure after retries: ${error.message}`);

    // API failed — return suspicious instead of trusting it
    const fallbackResult = createFallbackResult('api_failure');
    // Don't cache failures so we retry next time
    return fallbackResult;
  }
}

// ─── Result Factories ────────────────────────────────────────────────────────

function createSafeResult(reason) {
  return {
    safe: true,
    flagged: false,
    provider: 'none',
    reason,
    scores: { nsfw: 0, sexual: 0, violence: 0 },
    categories: { nsfw: false, sexual: false, violence: false },
    cached: false
  };
}

function createFallbackResult(reason) {
  return {
    safe: false,
    flagged: true,
    provider: 'fallback',
    reason,
    isFallback: true,
    scores: { nsfw: 0, sexual: 0, violence: 0 },
    categories: { nsfw: false, sexual: false, violence: false },
    cached: false
  };
}

function cacheResult(avatarHash, result) {
  if (!avatarHash) return;
  try {
    // Don't cache raw API response data, only our processed result
    const cacheableResult = { ...result };
    delete cacheableResult.raw;
    database.cacheAvatarResult(avatarHash, cacheableResult);
  } catch (e) {
    console.warn(`[AVATAR MOD] Failed to cache result: ${e.message}`);
  }
}

module.exports = {
  checkAvatar,
  extractAvatarHash,
  // Exported for testing
  _sightengineCheck: sightengineCheck
};
