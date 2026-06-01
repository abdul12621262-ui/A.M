const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const scanner = require('../services/scanner');
const modLogger = require('../services/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('quarantine')
    .setDescription('Force quarantine a user')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to quarantine')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('reason')
        .setDescription('Reason for quarantine')
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Roles).', ephemeral: true });
    }

    await interaction.deferReply();

    const targetUser = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'Manual quarantine by moderator';
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    if (!member) {
      return interaction.editReply('❌ User not found in this server.');
    }

    if (member.user.bot) {
      return interaction.editReply('❌ Cannot quarantine bot accounts.');
    }

    try {
      await scanner.ensureQuarantineSetup(interaction.guild);
      await scanner.quarantineMember(member, reason, interaction.user.id);

      await modLogger.logModAction(interaction.guild, {
        action: 'quarantine',
        targetUser: member.user,
        moderator: interaction.user,
        reason
      });

      await interaction.editReply(`🔒 **${member.user.username}** has been quarantined.\n📝 Reason: ${reason}`);
    } catch (error) {
      await interaction.editReply(`❌ Failed to quarantine: ${error.message}`);
    }
  }
};
