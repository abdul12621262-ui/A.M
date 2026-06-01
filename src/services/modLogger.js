const { EmbedBuilder, ChannelType } = require('discord.js');
const config = require('../../config.json');
const settingsService = require('./settingsService');

/**
 * Mod Logging Service
 * Sends structured embed messages to the mod-log channel.
 */

function getModLogChannel(guild) {
  const guildConfig = settingsService.getGuildConfig(guild.id);
  const channelName = guildConfig?.modLogChannelName || process.env.MOD_LOG_CHANNEL || config.modLog.channelName;
  return guild.channels.cache.find(
    ch => ch.type === ChannelType.GuildText && ch.name === channelName
  );
}

async function logScanResult(guild, scanResult) {
  const channel = getModLogChannel(guild);
  if (!channel) return;

  const { profile, assessment } = scanResult;
  const color = assessment.shouldQuarantine ? 0xEF4444 : 0x22C55E;
  const title = assessment.shouldQuarantine ? '🚨 User Quarantined by Scan' : '✅ User Passed Scan';

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setThumbnail(profile.avatarUrl)
    .addFields(
      { name: '👤 Username', value: profile.username || 'N/A', inline: true },
      { name: '📛 Display Name', value: profile.displayName || 'N/A', inline: true },
      { name: '🆔 User ID', value: scanResult.userId, inline: true },
      { name: '📅 Account Created', value: `<t:${Math.floor(profile.createdAt.getTime() / 1000)}:R>`, inline: true },
      { name: '⚠️ Risk Score', value: `**${assessment.score}** / ${assessment.threshold}`, inline: true },
      { name: '📊 Status', value: assessment.shouldQuarantine ? '🔴 Quarantined' : '🟢 Clear', inline: true }
    )
    .setTimestamp();

  const breakdownLines = Object.entries(assessment.breakdown)
    .map(([key, val]) => `\`${key}\`: +${val}`)
    .join('\n');
  if (breakdownLines) {
    embed.addFields({ name: '📋 Score Breakdown', value: breakdownLines, inline: false });
  }

  if (assessment.flags && assessment.flags.length > 0) {
    embed.addFields({
      name: '🚩 Flags',
      value: assessment.flags.map(f => `• ${f}`).join('\n').slice(0, 1024),
      inline: false
    });
  }

  await channel.send({ embeds: [embed] }).catch(console.error);
}

async function logModAction(guild, { action, targetUser, moderator, reason, extra }) {
  const channel = getModLogChannel(guild);
  if (!channel) return;

  const colors = {
    quarantine: 0xEF4444,
    release: 0x22C55E,
    approve: 0x3B82F6,
    manual_scan: 0xF59E0B,
    api_failure: 0xF59E0B,
    join_scan: 0x6366F1
  };

  const icons = {
    quarantine: '🔒',
    release: '🔓',
    approve: '✅',
    manual_scan: '🔍',
    api_failure: '⚠️',
    join_scan: '🧪'
  };

  const formattedAction = action.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());

  const fields = [
    { name: 'Target', value: `<@${targetUser.id}> (${targetUser.username})`, inline: true },
    { name: 'Moderator', value: moderator ? `<@${moderator.id}>` : 'System', inline: true }
  ];

  if (reason) {
    fields.push({ name: 'Reason', value: reason, inline: false });
  }

  if (extra && typeof extra === 'object') {
    Object.entries(extra).forEach(([key, value]) => {
      fields.push({ name: `Additional: ${key}`, value: String(value).slice(0, 1024), inline: false });
    });
  }

  const embed = new EmbedBuilder()
    .setColor(colors[action] || 0x6B7280)
    .setTitle(`${icons[action] || '📝'} ${formattedAction}`)
    .addFields(fields)
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
}

async function logError(guild, { context, error }) {
  const channel = getModLogChannel(guild);
  if (!channel) return;

  const embed = new EmbedBuilder()
    .setColor(0xF59E0B)
    .setTitle('⚠️ System Error')
    .addFields(
      { name: 'Context', value: context, inline: false },
      { name: 'Error', value: `\`\`\`${String(error).slice(0, 900)}\`\`\``, inline: false }
    )
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
}

module.exports = { logScanResult, logModAction, logError, getModLogChannel };
