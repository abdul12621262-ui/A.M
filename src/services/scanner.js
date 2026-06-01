const { ChannelType, PermissionFlagsBits } = require('discord.js');
const riskEngine = require('./riskEngine');
const database = require('./database');
const settingsService = require('./settingsService');
const config = require('../../config.json');

/**
 * Scanner Service
 * Orchestrates the full scan pipeline: profile extraction → risk evaluation → database storage.
 */

function extractProfile(member) {
  return {
    username: member.user.username,
    displayName: member.user.globalName || member.displayName || member.user.username,
    nickname: member.nickname,
    avatarUrl: member.user.displayAvatarURL({ size: 512, extension: 'png' }),
    createdAt: member.user.createdAt
  };
}

async function scanMember(member, options = {}) {
  const profile = extractProfile(member);
  const assessment = await riskEngine.evaluateRisk(profile);
  assessment.triggered = assessment.shouldQuarantine;

  const status = assessment.shouldQuarantine ? 'quarantined' : 'scanned';
  const actionType = options.initiator === 'auto' ? 'scan' : 'manual_scan';

  database.upsertUser({
    discordId: member.id,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    riskScore: assessment.score,
    status,
    breakdown: assessment.breakdown,
    flags: assessment.flags
  });

  database.logAction({
    discordId: member.id,
    guildId: member.guild.id,
    actionType,
    reason: assessment.flags.join('; ') || 'No flags triggered',
    moderatorId: options.initiator !== 'auto' ? options.initiator : null,
    riskScore: assessment.score,
    metadata: { breakdown: assessment.breakdown }
  });

  return { userId: member.id, profile, assessment, status };
}

async function scanUser(member, options = {}) {
  return scanMember(member, options);
}

function getQuarantineChannel(guild, guildConfig) {
  const channelName = guildConfig?.quarantineChannelName || config.quarantine.channelName;
  return guild.channels.cache.find(
    ch => ch.type === ChannelType.GuildText && ch.name === channelName
  );
}

async function createPrivateQuarantineChannel(member, role, guildConfig) {
  const guild = member.guild;
  const channelPrefix = guildConfig?.quarantineChannelName || config.quarantine.channelName;
  const channelName = `${channelPrefix}-${member.id}`;
  let channel = guild.channels.cache.find(
    ch => ch.type === ChannelType.GuildText && ch.name === channelName
  );

  if (channel) return channel;

  return guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    permissionOverwrites: [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
      { id: role.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
      { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
    ],
    reason: 'Created private quarantine channel for member'
  });
}

async function quarantineMember(member, reason, moderatorId) {
  const guild = member.guild;
  const guildConfig = settingsService.getGuildConfig(guild.id);
  const { role } = await ensureQuarantineSetup(guild);

  if (!member.roles.cache.has(role.id)) {
    await member.roles.add(role, reason);
  }

  await createPrivateQuarantineChannel(member, role, guildConfig).catch(() => null);

  database.updateUserStatus(member.id, 'quarantined');
  database.logAction({
    discordId: member.id,
    guildId: guild.id,
    actionType: moderatorId ? 'manual_quarantine' : 'quarantine',
    reason,
    moderatorId
  });

  return true;
}

async function releaseMember(member, reason, moderatorId) {
  const guildConfig = settingsService.getGuildConfig(member.guild.id);
  const roleName = guildConfig.quarantineRoleName || config.quarantine.roleName;
  const role = member.guild.roles.cache.find(r => r.name === roleName);
  if (role && member.roles.cache.has(role.id)) {
    await member.roles.remove(role, reason).catch(() => null);
  }

  const channelPrefix = guildConfig?.quarantineChannelName || config.quarantine.channelName;
  const privateChannelName = `${channelPrefix}-${member.id}`;
  const privateChannel = member.guild.channels.cache.find(
    ch => ch.type === ChannelType.GuildText && ch.name === privateChannelName
  );

  if (privateChannel) {
    await privateChannel.delete(reason).catch(() => null);
  }

  database.updateUserStatus(member.id, 'released');
  database.logAction({
    discordId: member.id,
    guildId: member.guild.id,
    actionType: 'manual_release',
    reason,
    moderatorId
  });

  return true;
}

async function ensureQuarantineSetup(guild) {
  try {
    const guildConfig = settingsService.getGuildConfig(guild.id);
    const roleName = guildConfig.quarantineRoleName || config.quarantine.roleName;
    const channelName = guildConfig.quarantineChannelName || config.quarantine.channelName;

    let role = guild.roles.cache.find(r => r.name === roleName);
    if (!role) {
      role = await guild.roles.create({
        name: roleName,
        color: 0xFF6B6B,
        permissions: [],
        reason: 'Auto-created quarantine role'
      });
      console.log(`[SETUP] Created quarantine role in ${guild.name}`);
    }

    let channel = getQuarantineChannel(guild, guildConfig);
    if (!channel) {
      channel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
        ],
        reason: 'Auto-created quarantine channel'
      });
      console.log(`[SETUP] Created quarantine channel in ${guild.name}`);
    }

    const textChannels = guild.channels.cache.filter(
      ch => ch.type === ChannelType.GuildText && ch.id !== channel.id && !ch.name.startsWith(`${channelName}-`)
    );

    for (const [, ch] of textChannels) {
      await ch.permissionOverwrites.edit(role.id, {
        ViewChannel: false,
        SendMessages: false
      }, { reason: 'Quarantine lockdown' }).catch(() => {});
    }

    return { role, channel };
  } catch (error) {
    console.error(`[SETUP ERROR] ${error.message}`);
    throw new Error('Failed to ensure quarantine setup. Check bot channel and role permissions.');
  }
}

module.exports = {
  scanMember,
  scanUser,
  quarantineMember,
  releaseMember,
  ensureQuarantineSetup,
  extractProfile
};
