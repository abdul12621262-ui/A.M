const database = require('./database');
const config = require('../../config.json');

function getGuildConfig(guildId) {
  const row = database.getGuildSettings(guildId);

  return {
    quarantineRoleName: row?.quarantine_role_name || config.quarantine.roleName,
    modLogChannelName: row?.mod_log_channel_name || process.env.MOD_LOG_CHANNEL || config.modLog.channelName,
    quarantineChannelName: config.quarantine.channelName
  };
}

function setGuildSettings(guildId, settings) {
  const existing = database.getGuildSettings(guildId) || {};
  const quarantineRoleName = settings.quarantineRoleName ?? existing.quarantine_role_name ?? config.quarantine.roleName;
  const modLogChannelName = settings.modLogChannelName ?? existing.mod_log_channel_name ?? process.env.MOD_LOG_CHANNEL || config.modLog.channelName;

  return database.upsertGuildSettings({
    guildId,
    quarantineRoleName,
    modLogChannelName
  });
}

module.exports = { getGuildConfig, setGuildSettings };