const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const database = require('../services/database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Show stored scan data and risk history for a user')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to look up')
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ You lack the required permission (Manage Roles).', ephemeral: true });
    }

    await interaction.deferReply();

    const targetUser = interaction.options.getUser('user');
    const userData = database.getUser(targetUser.id);

    if (!userData) {
      return interaction.editReply(`❌ No scan data found for **${targetUser.username}**. Use \`/scan\` first.`);
    }

    const statusEmoji = {
      scanned: '🟢',
      quarantined: '🔴',
      released: '🟡',
      approved: '✅'
    };

    const embed = new EmbedBuilder()
      .setColor(userData.status === 'quarantined' ? 0xEF4444 : 0x3B82F6)
      .setTitle(`📋 User Info: ${userData.username}`)
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: '👤 Username', value: userData.username, inline: true },
        { name: '📛 Display Name', value: userData.display_name || 'N/A', inline: true },
        { name: '🆔 Discord ID', value: userData.discord_id, inline: true },
        { name: '📊 Status', value: `${statusEmoji[userData.status] || '⚪'} ${userData.status}`, inline: true },
        { name: '⚠️ Risk Score', value: String(userData.risk_score), inline: true },
        { name: '📅 Last Scan', value: userData.last_scan || 'N/A', inline: true }
      );

    if (userData.risk_breakdown && Object.keys(userData.risk_breakdown).length > 0) {
      const breakdown = Object.entries(userData.risk_breakdown)
        .map(([k, v]) => `\`${k}\`: +${v}`)
        .join('\n');
      embed.addFields({ name: '📋 Risk Breakdown', value: breakdown });
    }

    if (userData.flags && userData.flags.length > 0) {
      embed.addFields({
        name: '🚩 Flags',
        value: userData.flags.map(f => `• ${f}`).join('\n').slice(0, 1024)
      });
    }

    const actions = database.getActions(targetUser.id, 10);
    if (actions.length > 0) {
      const historyLines = actions.map(a => {
        const time = a.timestamp ? `<t:${Math.floor(new Date(a.timestamp + 'Z').getTime() / 1000)}:R>` : 'N/A';
        return `${time} — \`${a.action_type}\`: ${a.reason || 'N/A'}`;
      }).join('\n').slice(0, 1024);

      embed.addFields({ name: '📜 Recent History', value: historyLines });
    }

    embed.setTimestamp().setFooter({ text: `Requested by ${interaction.user.username}` });

    await interaction.editReply({ embeds: [embed] });
  }
};
