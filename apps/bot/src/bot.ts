import type { Guild, GuildMember, Message } from "discord.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";

import { createApiService } from "./api-service.ts";
import type { Config } from "./config.ts";
import { findMemberByUsername, toGuildUser } from "./members.ts";
import type { Divorce, Gift, Trade } from "./mudae/ownership.ts";
import { mentionsOwnershipChange, parseOwnershipChange } from "./mudae/ownership.ts";
import { parseCharacterClaim } from "./mudae/roll.ts";
import { RegistrationSync } from "./registrations.ts";
import {
  formatClaimReply,
  formatDivorceReply,
  formatGiftReply,
  formatTradeReply,
} from "./replies.ts";

const maxHandledMessages = 1000;

type GuildMessage = Message<true>;

async function findMember(guild: Guild, username: string): Promise<GuildMember | null> {
  const cached = findMemberByUsername(guild.members.cache.values(), username);
  if (cached) {
    return cached;
  }
  const found = await guild.members.search({ query: username, limit: 10 });
  return findMemberByUsername(found.values(), username);
}

function reply(message: Message, content: string) {
  return message.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
}

export async function startBot(config: Config) {
  const api = createApiService({
    baseUrl: config.apiService.url,
    token: config.apiService.apiToken,
  });
  const registrations = new RegistrationSync(api);
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message],
  });

  const handledMessages = new Set<string>();

  function rememberMessage(messageId: string) {
    handledMessages.add(messageId);
    if (handledMessages.size > maxHandledMessages) {
      const [oldest] = handledMessages;
      if (oldest) {
        handledMessages.delete(oldest);
      }
    }
  }

  async function handleMudaeEdit(message: Message) {
    if (
      message.author.id !== config.mudaeBotId ||
      !message.inGuild() ||
      handledMessages.has(message.id)
    ) {
      return;
    }
    const claim = parseCharacterClaim(message.embeds.map((embed) => embed.data));
    if (!claim) {
      return;
    }
    rememberMessage(message.id);
    const source = {
      guildId: message.guildId,
      channelId: message.channelId,
      messageId: message.id,
    };
    const claimer = await findMember(message.guild, claim.claimedBy);
    if (!claimer) {
      console.warn("[claim] no member has the claimer's username", { ...source, ...claim });
      return;
    }
    await api.recordClaim(message.guildId, {
      user: toGuildUser(claimer),
      character: {
        characterId: claim.characterId,
        name: claim.characterName,
        series: claim.series,
      },
    });
    console.info("[claim]", { ...source, ...claim, claimerId: claimer.id });
    await reply(message, formatClaimReply(claim));
  }

  async function handleDivorce(message: GuildMessage, divorce: Divorce) {
    const member = await findMember(message.guild, divorce.username);
    if (!member) {
      console.warn("[divorce] no member has the username", { messageId: message.id, ...divorce });
      return;
    }
    const changes = await api.recordDivorce(message.guildId, {
      userId: member.id,
      characterName: divorce.characterName,
    });
    console.info("[divorce]", { messageId: message.id, ...divorce, changes });
    await reply(message, formatDivorceReply(divorce, changes));
  }

  async function handleGift(message: GuildMessage, gift: Gift) {
    const recipient = await message.guild.members.fetch(gift.recipientId).catch(() => null);
    if (!recipient) {
      console.warn("[gift] the recipient is not a member", { messageId: message.id, ...gift });
      return;
    }
    const changes = await api.recordGift(message.guildId, {
      recipient: toGuildUser(recipient),
      characterNames: gift.characterNames,
    });
    console.info("[gift]", { messageId: message.id, ...gift, changes });
    await reply(message, formatGiftReply(gift, recipient.user.username, changes));
  }

  async function handleTrade(message: GuildMessage, trade: Trade) {
    const changes = await api.recordTrade(message.guildId, { sides: trade.sides });
    console.info("[trade]", { messageId: message.id, ...trade, changes });
    await reply(message, formatTradeReply(trade, changes));
  }

  async function handleMudaeMessage(message: Message) {
    if (
      message.author.id !== config.mudaeBotId ||
      !message.inGuild() ||
      handledMessages.has(message.id)
    ) {
      return;
    }
    const change = parseOwnershipChange(message.content);
    if (!change) {
      if (mentionsOwnershipChange(message.content)) {
        console.warn("[ownership] unrecognised Mudae message", {
          messageId: message.id,
          content: message.content,
        });
      }
      return;
    }
    rememberMessage(message.id);
    switch (change.kind) {
      case "divorce":
        return handleDivorce(message, change);
      case "gift":
        return handleGift(message, change);
      case "trade":
        return handleTrade(message, change);
    }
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
    // Mudae may post the end of a divorce, gift or trade by editing its confirmation prompt.
    handleMudaeMessage(newMessage).catch((error: unknown) => {
      console.error("Failed to handle a Mudae divorce, gift or trade:", error);
    });
    if (!oldMessage.partial && parseCharacterClaim(oldMessage.embeds.map((embed) => embed.data))) {
      return;
    }
    handleMudaeEdit(newMessage).catch((error: unknown) => {
      console.error("Failed to handle Mudae claim:", error);
    });
  });

  client.on(Events.MessageCreate, (message) => {
    handleMudaeMessage(message).catch((error: unknown) => {
      console.error("Failed to handle a Mudae divorce, gift or trade:", error);
    });
  });

  client.on(Events.Error, (error) => {
    console.error("Discord client error:", error);
  });

  await client.login(config.discordToken);
}
