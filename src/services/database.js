const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', '..', 'data', 'moderation.db');

let db;

/**
 * Initialize the SQLite database and create tables if they don't exist.
 * Uses WAL mode for better concurrent read performance.
 */
function initialize() {
  // Ensure data directory exists
  const fs = require('fs');
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  db = new Database(DB_PATH);

  // Performance optimizations
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discord_id TEXT UNIQUE NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT,
      avatar_url TEXT,
      risk_score INTEGER DEFAULT 0,
      status TEXT DEFAULT 'scanned' CHECK(status IN ('scanned', 'quarantined', 'released', 'approved')),
      risk_breakdown TEXT,
      flags TEXT,
      first_scan TEXT DEFAULT (datetime('now')),
      last_scan TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discord_id TEXT NOT NULL,
      guild_id TEXT NOT NULL,
      action_type TEXT NOT NULL CHECK(action_type IN (
        'scan', 'quarantine', 'release', 'approve',
        'manual_scan', 'manual_quarantine', 'manual_release',
        'avatar_flag', 'username_flag', 'api_failure'
      )),
      reason TEXT,
      moderator_id TEXT,
      risk_score INTEGER,
      metadata TEXT,
      timestamp TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS avatar_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      avatar_hash TEXT UNIQUE NOT NULL,
      result TEXT NOT NULL,
      checked_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS guild_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT UNIQUE NOT NULL,
      quarantine_role_name TEXT,
      mod_log_channel_name TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_discord_id ON users(discord_id);
    CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    CREATE INDEX IF NOT EXISTS idx_actions_discord_id ON actions(discord_id);
    CREATE INDEX IF NOT EXISTS idx_actions_guild_id ON actions(guild_id);
    CREATE INDEX IF NOT EXISTS idx_actions_timestamp ON actions(timestamp);
    CREATE INDEX IF NOT EXISTS idx_avatar_cache_hash ON avatar_cache(avatar_hash);
    CREATE INDEX IF NOT EXISTS idx_settings_guild_id ON guild_settings(guild_id);
  `);

  console.log('[DATABASE] Initialized successfully');
  return db;
}

/**
 * Get the database instance
 */
function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initialize() first.');
  }
  return db;
}

// ─── User Operations ─────────────────────────────────────────────────────────

/**
 * Upsert a scanned user record.
 */
function upsertUser({ discordId, username, displayName, avatarUrl, riskScore, status, breakdown, flags }) {
  const stmt = getDb().prepare(`
    INSERT INTO users (discord_id, username, display_name, avatar_url, risk_score, status, risk_breakdown, flags, last_scan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(discord_id) DO UPDATE SET
      username = excluded.username,
      display_name = excluded.display_name,
      avatar_url = excluded.avatar_url,
      risk_score = excluded.risk_score,
      status = excluded.status,
      risk_breakdown = excluded.risk_breakdown,
      flags = excluded.flags,
      last_scan = datetime('now')
  `);

  return stmt.run(
    discordId,
    username,
    displayName || null,
    avatarUrl || null,
    riskScore || 0,
    status || 'scanned',
    breakdown ? JSON.stringify(breakdown) : null,
    flags ? JSON.stringify(flags) : null
  );
}

/**
 * Get a user by Discord ID.
 */
function getUser(discordId) {
  const row = getDb().prepare('SELECT * FROM users WHERE discord_id = ?').get(discordId);
  if (row) {
    row.risk_breakdown = row.risk_breakdown ? JSON.parse(row.risk_breakdown) : {};
    row.flags = row.flags ? JSON.parse(row.flags) : [];
  }
  return row;
}

/**
 * Update user status.
 */
function updateUserStatus(discordId, status) {
  return getDb().prepare('UPDATE users SET status = ? WHERE discord_id = ?').run(status, discordId);
}

/**
 * Get all users with a specific status.
 */
function getUsersByStatus(status) {
  return getDb().prepare('SELECT * FROM users WHERE status = ? ORDER BY last_scan DESC').all(status);
}

// ─── Action Operations ───────────────────────────────────────────────────────

/**
 * Log a moderation action.
 */
function logAction({ discordId, guildId, actionType, reason, moderatorId, riskScore, metadata }) {
  const stmt = getDb().prepare(`
    INSERT INTO actions (discord_id, guild_id, action_type, reason, moderator_id, risk_score, metadata)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  return stmt.run(
    discordId,
    guildId,
    actionType,
    reason || null,
    moderatorId || null,
    riskScore || null,
    metadata ? JSON.stringify(metadata) : null
  );
}

/**
 * Get action history for a user.
 */
function getActions(discordId, limit = 20) {
  return getDb().prepare(
    'SELECT * FROM actions WHERE discord_id = ? ORDER BY timestamp DESC LIMIT ?'
  ).all(discordId, limit);
}

/**
 * Get recent actions across all users in a guild.
 */
function getRecentActions(guildId, limit = 50) {
  return getDb().prepare(
    'SELECT * FROM actions WHERE guild_id = ? ORDER BY timestamp DESC LIMIT ?'
  ).all(guildId, limit);
}

/**
 * Get guild settings.
 */
function getGuildSettings(guildId) {
  const row = getDb().prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  return row || null;
}

/**
 * Upsert guild settings.
 */
function upsertGuildSettings({ guildId, quarantineRoleName, modLogChannelName }) {
  const stmt = getDb().prepare(`
    INSERT INTO guild_settings (guild_id, quarantine_role_name, mod_log_channel_name, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(guild_id) DO UPDATE SET
      quarantine_role_name = excluded.quarantine_role_name,
      mod_log_channel_name = excluded.mod_log_channel_name,
      updated_at = datetime('now')
  `);

  return stmt.run(
    guildId,
    quarantineRoleName || null,
    modLogChannelName || null
  );
}

// ─── Avatar Cache Operations ─────────────────────────────────────────────────

/**
 * Get cached avatar moderation result.
 */
function getCachedAvatar(avatarHash) {
  const config = require('../../config.json');
  const expiryHours = config.avatarModeration?.cacheExpiryHours || 24;

  const row = getDb().prepare(`
    SELECT * FROM avatar_cache 
    WHERE avatar_hash = ? 
    AND datetime(checked_at, '+' || ? || ' hours') > datetime('now')
  `).get(avatarHash, expiryHours);

  return row ? JSON.parse(row.result) : null;
}

/**
 * Cache an avatar moderation result.
 */
function cacheAvatarResult(avatarHash, result) {
  const stmt = getDb().prepare(`
    INSERT INTO avatar_cache (avatar_hash, result)
    VALUES (?, ?)
    ON CONFLICT(avatar_hash) DO UPDATE SET
      result = excluded.result,
      checked_at = datetime('now')
  `);

  return stmt.run(avatarHash, JSON.stringify(result));
}

// ─── Stats Operations ────────────────────────────────────────────────────────

/**
 * Get server moderation statistics.
 */
function getStats(guildId) {
  const db = getDb();

  const totalScanned = db.prepare(
    'SELECT COUNT(DISTINCT discord_id) as count FROM actions WHERE guild_id = ? AND action_type IN (\'scan\', \'manual_scan\')'
  ).get(guildId);

  const totalQuarantined = db.prepare(
    'SELECT COUNT(*) as count FROM users WHERE status = \'quarantined\''
  ).get();

  const totalReleased = db.prepare(
    'SELECT COUNT(*) as count FROM users WHERE status IN (\'released\', \'approved\')'
  ).get();

  const totalActions = db.prepare(
    'SELECT COUNT(*) as count FROM actions WHERE guild_id = ?'
  ).get(guildId);

  const recentQuarantines = db.prepare(
    'SELECT COUNT(*) as count FROM actions WHERE guild_id = ? AND action_type IN (\'quarantine\', \'manual_quarantine\') AND timestamp > datetime(\'now\', \'-7 days\')'
  ).get(guildId);

  const avgRiskScore = db.prepare(
    'SELECT AVG(risk_score) as avg FROM users WHERE risk_score > 0'
  ).get();

  const topFlags = db.prepare(`
    SELECT action_type, COUNT(*) as count 
    FROM actions WHERE guild_id = ? 
    GROUP BY action_type 
    ORDER BY count DESC 
    LIMIT 5
  `).all(guildId);

  return {
    totalScanned: totalScanned?.count || 0,
    totalQuarantined: totalQuarantined?.count || 0,
    totalReleased: totalReleased?.count || 0,
    totalActions: totalActions?.count || 0,
    recentQuarantines: recentQuarantines?.count || 0,
    avgRiskScore: Math.round(avgRiskScore?.avg || 0),
    topFlags
  };
}

/**
 * Clean up expired avatar cache entries.
 */
function cleanupAvatarCache() {
  const config = require('../../config.json');
  const expiryHours = config.avatarModeration?.cacheExpiryHours || 24;

  return getDb().prepare(`
    DELETE FROM avatar_cache 
    WHERE datetime(checked_at, '+' || ? || ' hours') < datetime('now')
  `).run(expiryHours);
}

/**
 * Close the database connection gracefully.
 */
function close() {
  if (db) {
    db.close();
    db = null;
    console.log('[DATABASE] Connection closed');
  }
}

module.exports = {
  initialize,
  getDb,
  upsertUser,
  getUser,
  updateUserStatus,
  getUsersByStatus,
  logAction,
  getActions,
  getRecentActions,
  getGuildSettings,
  upsertGuildSettings,
  getCachedAvatar,
  cacheAvatarResult,
  getStats,
  cleanupAvatarCache,
  close
};
