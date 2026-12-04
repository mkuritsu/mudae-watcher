import type { Message } from "discord.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";

import { createApiService } from "./api-service.ts";
import type { Config } from "./config.ts";
import type { CharacterClaim } from "./mudae/roll.ts";
import { characterPageUrl, parseCharacterClaim } from "./mudae/roll.ts";
import { RegistrationSync } from "./registrations.ts";

const kakeraEmoji = "<:kakera:1578462804535418880>";
const maxReportedClaims = 1000;

function formatClaimReply(claim: CharacterClaim): string {
  const characterLink = `[${claim.characterId}](<${characterPageUrl(claim.characterId)}>)`;
  const kakera = `${claim.kakeraValue}${kakeraEmoji}`;
  return `Character ${characterLink} claim of ${kakera} by **${claim.claimedBy}** was been watched 🔍`;
}

export async function startBot(config: Config) {
  const registrations = new RegistrationSync(
    createApiService({ baseUrl: config.apiService.url, token: config.apiService.apiToken }),
  );
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message],
  });

  const reportedClaims = new Set<string>();

  function rememberClaim(messageId: string) {
    reportedClaims.add(messageId);
    if (reportedClaims.size > maxReportedClaims) {
      const [oldest] = reportedClaims;
      if (oldest) {
        reportedClaims.delete(oldest);
      }
    }
  }

  async function handleMudaeEdit(message: Message) {
    if (message.author.id !== config.mudaeBotId || reportedClaims.has(message.id)) {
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
    registrations
      .sync(() => readyClient.guilds.cache.keys())
      .then(({ toAdd, toRemove }) => {
        console.info("[registrations] synced", { added: toAdd, removed: toRemove });
      })
      .catch((error: unknown) => {
        console.error("Failed to sync guild registrations:", error);
      });
  });

  client.on(Events.GuildCreate, (guild) => {
    console.info("[registrations] joined guild", { guildId: guild.id, name: guild.name });
    registrations.add(guild.id).catch((error: unknown) => {
      console.error(`Failed to register guild ${guild.id}:`, error);
    });
  });

  client.on(Events.GuildDelete, (guild) => {
    if (!guild.available) {
      return;
    }
    console.info("[registrations] left guild", { guildId: guild.id });
    registrations.remove(guild.id).catch((error: unknown) => {
      console.error(`Failed to unregister guild ${guild.id}:`, error);
    });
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

  await client.login(config.discordToken);
}
