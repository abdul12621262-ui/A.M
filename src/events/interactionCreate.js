/**
 * interactionCreate event handler
 * Routes slash commands to their execute() handlers.
 */
module.exports = {
  name: 'interactionCreate',
  once: false,

  async execute(interaction) {
    if (!interaction.isChatInputCommand()) return;

    const command = interaction.client.commands.get(interaction.commandName);
    if (!command) {
      console.warn(`[CMD] Unknown command: ${interaction.commandName}`);
      return;
    }

    try {
      await command.execute(interaction);
    } catch (error) {
      console.error(`[CMD ERROR] /${interaction.commandName}: ${error.message}`);
      console.error(error.stack);

      const reply = {
        content: '❌ An error occurred while executing this command.',
        ephemeral: true
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(reply).catch(() => {});
      } else {
        await interaction.reply(reply).catch(() => {});
      }
    }
  }
};
