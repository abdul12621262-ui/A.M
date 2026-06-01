const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const settingsService = require('../services/settingsService');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Manage guild moderation settings')
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('Show current moderation settings for this server')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('quarantine-role')
        .setDescription('Set the quarantine role name for this server')
        .addStringOption(option =>
          option
            .setName('name')
            .setDescription('The exact name of the quarantine role')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('mod-log-channel')
        .setDescription('Set the mod log channel name for this server')
        .addStringOption(option =>
          option
            .setName('name')
            .setDescription('The channel name for mod log messages')
            .setRequired(true)
        )
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Server).', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const subcommand = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    try {
      if (subcommand === 'view') {
        const guildConfig = settingsService.getGuildConfig(guildId);
        const embed = new EmbedBuilder()
          .setColor(0x4B5563)
          .setTitle('⚙️ Guild Moderation Configuration')
          .addFields(
            { name: 'Quarantine Role', value: guildConfig.quarantineRoleName || 'Not configured', inline: false },
            { name: 'Mod Log Channel', value: guildConfig.modLogChannelName || 'Not configured', inline: false }
          )
          .setTimestamp();

        return interaction.editReply({ embeds: [embed] });
      }

      if (subcommand === 'quarantine-role') {
        const name = interaction.options.getString('name').trim();
        if (!name) {
          return interaction.editReply('❌ Please provide a valid role name.');
        }

        settingsService.setGuildSettings(guildId, { quarantineRoleName: name });
        return interaction.editReply(`✅ Quarantine role name set to **${name}**.`);
      }

      if (subcommand === 'mod-log-channel') {
        let name = interaction.options.getString('name').trim();
        if (name.startsWith('#')) {
          name = name.slice(1).trim();
        }
        if (!name) {
          return interaction.editReply('❌ Please provide a valid channel name.');
        }

        settingsService.setGuildSettings(guildId, { modLogChannelName: name });
        return interaction.editReply(`✅ Mod log channel name set to **${name}**.`);
      }

      return interaction.editReply('❌ Unknown subcommand.');
    } catch (error) {
      console.error('[CONFIG COMMAND]', error);
      return interaction.editReply('❌ Failed to update configuration.');
    }
  }
};