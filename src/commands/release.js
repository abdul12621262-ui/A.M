const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const scanner = require('../services/scanner');
const modLogger = require('../services/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('release')
    .setDescription('Remove quarantine from a user')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to release')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('reason')
        .setDescription('Reason for release')
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Roles).', ephemeral: true });
    }

    await interaction.deferReply();

    const targetUser = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'Released by moderator';
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    if (!member) {
      return interaction.editReply('❌ User not found in this server.');
    }

    try {
      await scanner.releaseMember(member, reason, interaction.user.id);

      await modLogger.logModAction(interaction.guild, {
        action: 'release',
        targetUser: member.user,
        moderator: interaction.user,
        reason
      });

      await interaction.editReply(`🔓 **${member.user.username}** has been released from quarantine.\n📝 Reason: ${reason}`);
    } catch (error) {
      await interaction.editReply(`❌ Failed to release: ${error.message}`);
    }
  }
};
