import type { Message } from "discord.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";

import type { CharacterClaim } from "./mudae/roll.ts";
import { characterPageUrl, parseCharacterClaim } from "./mudae/roll.ts";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Add it to apps/bot/.env (see apps/bot/.env.example).`);
  }
  return value;
}

const token = requireEnv("DISCORD_TOKEN");
const mudaeBotId = requireEnv("MUDAE_BOT_ID");
if (!/^\d{17,20}$/.test(mudaeBotId)) {
  throw new Error("MUDAE_BOT_ID must be a Discord user ID (a 17-20 digit snowflake).");
}
const kakeraEmoji = "<:kakera:1578462804535418880>";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Message],
});

const reportedClaims = new Set<string>();
const maxReportedClaims = 1000;

function rememberClaim(messageId: string) {
  reportedClaims.add(messageId);
  if (reportedClaims.size > maxReportedClaims) {
    const [oldest] = reportedClaims;
    if (oldest) {
      reportedClaims.delete(oldest);
    }
  }
}

function formatClaimReply(claim: CharacterClaim): string {
  const characterLink = `[${claim.characterId}](<${characterPageUrl(claim.characterId)}>)`;
  const kakera = `${claim.kakeraValue}${kakeraEmoji}`;
  return `Character ${characterLink} claim of ${kakera} by **${claim.claimedBy}** was been watched 🔍`;
}

async function handleMudaeEdit(message: Message) {
  if (message.author.id !== mudaeBotId || reportedClaims.has(message.id)) {
    return;
  }
  const claim = parseCharacterClaim(message.embeds.map((embed) => embed.data));
  if (!claim) {
    return;
  }
  rememberClaim(message.id);
  console.info("[claim]", {
    guildId: message.guildId,
    channelId: message.channelId,
    messageId: message.id,
    ...claim,
  });
  await message.reply({
    content: formatClaimReply(claim),
    allowedMentions: { parse: [], repliedUser: false },
  });
}

client.once(Events.ClientReady, (readyClient) => {
  console.info(`Logged in as ${readyClient.user.tag} (${readyClient.user.id})`);
});

client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
  if (!oldMessage.partial && parseCharacterClaim(oldMessage.embeds.map((embed) => embed.data))) {
    return;
  }
  handleMudaeEdit(newMessage).catch((error: unknown) => {
    console.error("Failed to handle Mudae claim:", error);
  });
});

client.on(Events.Error, (error) => {
  console.error("Discord client error:", error);
});

await client.login(token);
