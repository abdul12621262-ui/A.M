const scanner = require('../services/scanner');
const modLogger = require('../services/modLogger');

/**
 * guildMemberAdd event handler
 * Runs full scan pipeline on every new member join.
 */
module.exports = {
  name: 'guildMemberAdd',
  once: false,

  async execute(member) {
    // Skip bots
    if (member.user.bot) {
      console.log(`[SKIP] Bot account joined: ${member.user.username}`);
      return;
    }

    console.log(`[JOIN] ${member.user.username} (${member.id}) joined ${member.guild.name}`);

    try {
      // Ensure quarantine infrastructure is in place
      await scanner.ensureQuarantineSetup(member.guild);

      // Run full scan
      const result = await scanner.scanMember(member, { initiator: 'auto' });

      // Log scan to mod channel
      await modLogger.logScanResult(member.guild, result);

      // Apply quarantine if score exceeds threshold
      if (result.assessment.shouldQuarantine) {
        await scanner.quarantineMember(
          member,
          `Auto-quarantine: Risk score ${result.assessment.score} (threshold: ${result.assessment.threshold})`,
          null
        );
        await modLogger.logModAction(member.guild, {
          action: 'quarantine',
          targetUser: member.user,
          moderator: null,
          reason: `Auto-quarantine triggered by join scan (score: ${result.assessment.score})`
        });
        console.log(`[QUARANTINE] ${member.user.username} quarantined (score: ${result.assessment.score})`);
      } else {
        console.log(`[CLEAR] ${member.user.username} passed scan (score: ${result.assessment.score})`);
      }
    } catch (error) {
      console.error(`[JOIN ERROR] Failed to process ${member.user.username}: ${error.message}`);
      await modLogger.logError(member.guild, {
        context: `Join scan for ${member.user.username} (${member.id})`,
        error: error.message
      });
    }
  }
};
