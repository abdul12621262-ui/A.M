require('dotenv').config();
const database = require('./src/services/database');
const scanner = require('./src/services/scanner');

(async () => {
  try {
    database.initialize();

    const fakeMember = {
      id: '000000000000000000',
      user: {
        username: 'free-nitro-bot',
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png'
      },
      displayName: 'Free Nitro',
      nickname: null,
      guild: {
        id: 'test-guild',
        name: 'Test Guild'
      }
    };

    const result = await scanner.scanUser(fakeMember, { initiator: 'test-script' });
    console.log('Test scan completed');
    console.log('Assessment:', JSON.stringify(result.assessment, null, 2));
    console.log('Profile:', JSON.stringify(result.profile, null, 2));
    console.log('Status:', result.status);

    const stored = database.getUser(fakeMember.id);
    console.log('Stored user:', stored ? { discord_id: stored.discord_id, username: stored.username, risk_score: stored.risk_score, status: stored.status } : 'none');
  } catch (error) {
    console.error('Test script failed:', error);
  } finally {
    database.close();
  }
})();