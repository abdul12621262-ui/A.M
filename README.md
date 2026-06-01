# Discord Moderation Bot v2.0

Production-grade Discord moderation bot with automatic join-time risk analysis, avatar moderation, quarantine enforcement, and persistent audit logging.

## Features

- **Join Scanning** — Automatically scans every new guild member
- **Risk Scoring Engine** — Evaluates account age, username/display-name patterns, and avatar safety
- **Avatar Moderation** — Uses AI-based avatar content checks with database caching
- **Quarantine System** — Assigns a quarantined role, locks down channels, and creates a quarantine channel
- **Slash Commands** — `/scan`, `/quarantine`, `/release`, `/userinfo`, `/stats`, `/config`
- **Guild Settings** — Per-server quarantine role and mod-log channel names stored in SQLite
- **Mod Logging** — Posts rich embeds to a configured mod-log channel
- **SQLite Persistence** — Stores users, actions, guild settings, and avatar cache in `data/moderation.db`

## Project Structure

```
src/
├── commands/
│   ├── config.js
│   ├── quarantine.js
│   ├── release.js
│   ├── scan.js
│   ├── stats.js
│   └── userinfo.js
├── events/
│   ├── guildMemberAdd.js
│   ├── interactionCreate.js
│   └── ready.js
├── services/
│   ├── avatarModeration.js
│   ├── database.js
│   ├── modLogger.js
│   ├── riskEngine.js
│   ├── scanner.js
│   └── usernameAnalyzer.js
├── deploy-commands.js
└── index.js
```

## Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Create a `.env` file with the following values:

```env
DISCORD_TOKEN=your_bot_token
CLIENT_ID=your_application_client_id
MOD_LOG_CHANNEL=mod-logs
SIGHTENGINE_API_USER=your_api_user       # Optional
SIGHTENGINE_API_SECRET=your_api_secret   # Optional
```

### 3. Deploy Slash Commands
```bash
npm run deploy
```

### 4. Run the Bot
```bash
npm start
```

### 5. Run the Built-in Test Script
```bash
node test.js
```

## Database Initialization

The bot creates `data/moderation.db` automatically when it starts. The database includes:

- `users`: tracked Discord users, risk score, status, and last scan timestamp
- `actions`: moderation audit logs and scan history
- `guild_settings`: saved guild configuration for quarantine role and mod-log channel
- `avatar_cache`: cached avatar moderation results

## Required Permissions

The bot requires the following permissions in the guild:

- Manage Roles
- Manage Channels
- Send Messages
- Embed Links
- View Channels
- Read Message History

## Required Gateway Intents

- Guilds
- Guild Members
- Guild Messages

## Risk Scoring System

The risk engine applies weighted signals and quarantines users when the score reaches or exceeds `10`.

| Signal | Points |
| --- | --- |
| Account age less than threshold | +5 |
| Suspicious username/display name | +5 |
| Avatar flagged by AI | +10 |
| Link or invite in username/display-name | +6 |
| Random/spam pattern in name | +4 |
| Avatar API failure fallback penalty | +3 |
| **Quarantine threshold** | **≥ 10** |

## Usage

- `/scan @user` — manually scan a user and view a detailed breakdown
- `/quarantine @user [reason]` — force quarantine a user
- `/release @user [reason]` — remove quarantine and clean up channels
- `/userinfo @user` — show stored scan data and history
- `/stats` — show moderation statistics for your guild- `/config view` — show current per-server moderation settings
- `/config quarantine-role <name>` — set this guild's quarantine role name
- `/config mod-log-channel <name>` — set this guild's mod-log channel name