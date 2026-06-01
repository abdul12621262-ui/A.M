const database = require('../services/database');

/**
 * ready event handler
 * Fires once when the bot successfully connects.
 */
module.exports = {
  name: 'ready',
  once: true,

  async execute(client) {
    console.log('');
    console.log('╔══════════════════════════════════════════════╗');
    console.log('║       Discord Moderation Bot v2.0.0          ║');
    console.log('╠══════════════════════════════════════════════╣');
    console.log(`║  Bot:     ${client.user.tag.padEnd(34)}║`);
    console.log(`║  Guilds:  ${String(client.guilds.cache.size).padEnd(34)}║`);
    console.log(`║  Users:   ${String(client.users.cache.size).padEnd(34)}║`);
    console.log('╚══════════════════════════════════════════════╝');
    console.log('');

    // Schedule periodic avatar cache cleanup (every 6 hours)
    setInterval(() => {
      try {
        const cleaned = database.cleanupAvatarCache();
        if (cleaned.changes > 0) {
          console.log(`[CACHE] Cleaned ${cleaned.changes} expired avatar cache entries`);
        }
      } catch (e) {
        console.error(`[CACHE] Cleanup error: ${e.message}`);
      }
    }, 6 * 60 * 60 * 1000);
  }
};
