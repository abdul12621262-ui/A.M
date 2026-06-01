require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, Collection, GatewayIntentBits } = require('discord.js');
const database = require('./services/database');

// ─── Initialize Database ─────────────────────────────────────────────────────
database.initialize();

// ─── Create Client ───────────────────────────────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages
  ]
});

// ─── Load Commands ───────────────────────────────────────────────────────────
client.commands = new Collection();

const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));

for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  if ('data' in command && 'execute' in command) {
    client.commands.set(command.data.name, command);
    console.log(`[CMD] Loaded /${command.data.name}`);
  } else {
    console.warn(`[CMD] Skipping ${file} — missing data or execute`);
  }
}

// ─── Load Events ─────────────────────────────────────────────────────────────
const eventsPath = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsPath).filter(f => f.endsWith('.js'));

for (const file of eventFiles) {
  const event = require(path.join(eventsPath, file));
  if (event.once) {
    client.once(event.name, (...args) => event.execute(...args));
  } else {
    client.on(event.name, (...args) => event.execute(...args));
  }
  console.log(`[EVT] Loaded ${event.name} (${event.once ? 'once' : 'on'})`);
}

// ─── Error Handling ──────────────────────────────────────────────────────────
client.on('error', error => {
  console.error('[CLIENT ERROR]', error);
});

process.on('unhandledRejection', error => {
  console.error('[UNHANDLED REJECTION]', error);
});

process.on('SIGINT', () => {
  console.log('\n[SHUTDOWN] Closing database...');
  database.close();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n[SHUTDOWN] Closing database...');
  database.close();
  process.exit(0);
});

// ─── Login ───────────────────────────────────────────────────────────────────
if (!process.env.DISCORD_TOKEN) {
  console.error('[FATAL] DISCORD_TOKEN not set in .env file');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
