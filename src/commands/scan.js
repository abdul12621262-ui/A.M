const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const scanner = require('../services/scanner');
const modLogger = require('../services/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('scan')
    .setDescription('Manually run a full risk scan on a user')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to scan')
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Roles).', ephemeral: true });
    }

    await interaction.deferReply();

    const targetUser = interaction.options.getUser('user');
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    if (!member) {
      return interaction.editReply('❌ User not found in this server.');
    }

    if (member.user.bot) {
      return interaction.editReply('❌ Cannot scan bot accounts.');
    }

    try {
      const result = await scanner.scanUser(member, { initiator: interaction.user.id });
      const { profile, assessment } = result;
      const color = assessment.shouldQuarantine ? 0xEF4444 : 0x22C55E;

      const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(`🔍 Scan Results: ${profile.username}`)
        .setThumbnail(profile.avatarUrl)
        .addFields(
          { name: '👤 Username', value: profile.username, inline: true },
          { name: '📛 Display Name', value: profile.displayName || 'None', inline: true },
          { name: '🆔 User ID', value: member.id, inline: true },
          { name: '📅 Account Created', value: `<t:${Math.floor(profile.createdAt.getTime() / 1000)}:R>`, inline: true },
          { name: '⚠️ Risk Score', value: `**${assessment.score}** / ${assessment.threshold}`, inline: true },
          { name: '🎯 Action', value: assessment.shouldQuarantine ? '🔴 Should Quarantine' : '🟢 Clear', inline: true }
        );

      const breakdownLines = Object.entries(assessment.breakdown)
        .map(([key, val]) => `\`${key}\`: +${val}`)
        .join('\n');
      if (breakdownLines) {
        embed.addFields({ name: '📋 Score Breakdown', value: breakdownLines });
      }

      if (assessment.flags.length > 0) {
        embed.addFields({
          name: '🚩 Flags',
          value: assessment.flags.map(f => `• ${f}`).join('\n').slice(0, 1024)
        });
      }

      embed.setTimestamp().setFooter({ text: `Requested by ${interaction.user.username}` });

      await modLogger.logModAction(interaction.guild, {
        action: 'manual_scan',
        targetUser: member.user,
        moderator: interaction.user,
        reason: `Manual scan — Score: ${assessment.score}`
      });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await interaction.editReply(`❌ Scan failed: ${error.message}`);
    }
  }
};
