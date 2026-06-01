const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const database = require('../services/database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Show server moderation statistics')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Roles).', ephemeral: true });
    }

    await interaction.deferReply();

    const stats = database.getStats(interaction.guild.id);

    const embed = new EmbedBuilder()
      .setColor(0x6366F1)
      .setTitle(`📊 Moderation Stats — ${interaction.guild.name}`)
      .addFields(
        { name: '🔍 Total Scanned', value: String(stats.totalScanned), inline: true },
        { name: '🔒 Currently Quarantined', value: String(stats.totalQuarantined), inline: true },
        { name: '🔓 Released/Approved', value: String(stats.totalReleased), inline: true },
        { name: '📝 Total Actions', value: String(stats.totalActions), inline: true },
        { name: '🚨 Quarantines (7d)', value: String(stats.recentQuarantines), inline: true },
        { name: '📈 Avg Risk Score', value: String(stats.avgRiskScore), inline: true }
      )
      .setTimestamp()
      .setFooter({ text: `Requested by ${interaction.user.username}` });

    if (stats.topFlags && stats.topFlags.length > 0) {
      const flagLines = stats.topFlags
        .map(f => `\`${f.action_type}\`: ${f.count}`)
        .join('\n');
      embed.addFields({ name: '🏷️ Top Action Types', value: flagLines });
    }

    await interaction.editReply({ embeds: [embed] });
  }
};
