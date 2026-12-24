import type { BotAnswer, BotRequest, GuildUser } from "@mudae-watcher/service-contract";
import type { APIEmbed, Guild, GuildMember, Message, User } from "discord.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";

import { createApiService } from "./api-service.ts";
import type { Config } from "./config.ts";
import { formatUnknownCharacter, formatUnknownGiver, formatUnmatched } from "./failure-replies.ts";
import type { HaremTarget } from "./harem-tracker.ts";
import { HaremTracker } from "./harem-tracker.ts";
import {
  MEMBERS_PAGE,
  findMemberByUsername,
  listGuildUsers,
  toGuildUser,
  userProfile,
} from "./members.ts";
import type { HaremPage } from "./mudae/harem.ts";
import { parseHaremPage } from "./mudae/harem.ts";
import type { Divorce, Gift, PageGift, Trade } from "./mudae/ownership.ts";
import {
  mentionsOwnershipChange,
  parseOwnershipChange,
  parsePageGiftOffer,
} from "./mudae/ownership.ts";
import { parseRollLimit } from "./mudae/roll-command.ts";
import { PageGiftTracker } from "./page-gift-tracker.ts";
import { RegistrationSync } from "./registrations.ts";
import { RollBatcher } from "./roll-batcher.ts";
import { RollTracker } from "./roll-tracker.ts";
import { RollerTracker } from "./roller-tracker.ts";
import { SyncLink } from "./sync-link.ts";
import { formatRoomInvite, formatTradeOffer } from "./trade-announcements.ts";
import { postableChannels } from "./trade-channels.ts";

const maxHandledMessages = 1000;
// Tells the user Mudae Watcher picked up the `$mmkm` of their sync.
const HAREM_REACTION = "🔍";

type GuildMessage = Message<true>;

async function findMember(guild: Guild, username: string): Promise<GuildMember | null> {
  const cached = findMemberByUsername(guild.members.cache.values(), username);
  if (cached) {
    return cached;
  }
  const found = await guild.members.search({ query: username, limit: 10 });
  return findMemberByUsername(found.values(), username);
}

async function findProfile(guild: Guild, user: User): Promise<GuildUser> {
  const member = await guild.members.fetch(user.id).catch(() => null);
  return member ? toGuildUser(member) : userProfile(user);
}

async function reactToHaremCommand(message: GuildMessage, commandId: string) {
  try {
    await message.channel.messages.react(commandId, HAREM_REACTION);
  } catch (error: unknown) {
    console.warn("[sync] could not react to the $mmkm", { commandId, error });
  }
}

async function announce(
  guild: Guild,
  { channelId, partnerId }: { channelId: string; partnerId: string },
  embeds: ReadonlyArray<APIEmbed>,
): Promise<BotAnswer> {
  const channel = await guild.channels.fetch(channelId);
  if (!channel?.isSendable()) {
    return { kind: "failed" };
  }
  for (const [index, embed] of embeds.entries()) {
    await channel.send({
      ...(index === 0 && { content: `<@${partnerId}>` }),
      embeds: [embed],
      allowedMentions: { users: [partnerId] },
    });
  }
  return { kind: "announced" };
}

// Listing a guild's members needs the Server Members privileged intent turned on for the bot's
// application; without it Discord refuses and the worker is told the bot failed.
async function answerWorker(client: Client, request: BotRequest): Promise<BotAnswer> {
  const guild = client.guilds.cache.get(request.guildId);
  if (!guild) {
    return { kind: "failed" };
  }
  switch (request.kind) {
    case "list-members": {
      const members = await listGuildUsers(async (after) =>
        (
          await guild.members.list({ limit: MEMBERS_PAGE, cache: false, ...(after && { after }) })
        ).values(),
      );
      return { kind: "members", members };
    }
    case "get-member": {
      const member = await guild.members.fetch(request.userId).catch(() => null);
      return { kind: "member", member: member && !member.user.bot ? toGuildUser(member) : null };
    }
    case "list-channels":
      return { kind: "channels", channels: await postableChannels(guild) };
    case "announce-room":
      return announce(guild, request, [formatRoomInvite(request)]);
    case "announce-trade":
      return announce(guild, request, formatTradeOffer(request));
  }
}

// The container restarts the bot, so a failure it cannot recover from ends the process.
function exitForRestart(reason: string, error?: unknown): never {
  console.error(`${reason}, exiting so the bot restarts`, ...(error === undefined ? [] : [error]));
  process.exit(1);
}

function happenedAt(message: Message): string {
  return new Date(message.editedTimestamp ?? message.createdTimestamp).toISOString();
}

function reply(message: Message, embed: APIEmbed) {
  return message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } });
}

async function replyUnmatched(message: Message, change: string, unmatched: ReadonlyArray<string>) {
  if (unmatched.length > 0) {
    await reply(message, formatUnmatched(change, unmatched));
  }
}

export async function startBot(config: Config) {
  const api = createApiService({
    baseUrl: config.apiService.url,
    token: config.apiService.apiToken,
  });
  const registrations = new RegistrationSync(api);
  const harems = new HaremTracker();
  const rolls = new RollTracker();
  const rollers = new RollerTracker();
  const rollBatches = new RollBatcher(async (guildId, batch) => {
    try {
      const recorded = await api.recordRolls(guildId, batch);
      console.info("[roll] recorded", { guildId, rolls: batch.length, recorded });
    } catch (error: unknown) {
      console.error("Failed to record rolls:", { guildId, rolls: batch.length, error });
    }
  });
  const pageGifts = new PageGiftTracker();
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message],
  });
  const syncLink = new SyncLink({
    baseUrl: config.apiService.url,
    token: config.apiService.apiToken,
    onListening: (syncs) => {
      harems.setListening(syncs);
      console.info("[sync] listening for $mmkm", { syncs });
    },
    onGiveUp: () => {
      exitForRestart("Lost the sync connection to the worker");
    },
    onRequest: async (request) => {
      const answer = await answerWorker(client, request);
      console.info("[link] answered the worker", { request, answer: answer.kind });
      return answer;
    },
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

  async function noteRoll(message: Message) {
    if (!message.inGuild()) {
      return;
    }
    const { channelId, author, content, createdTimestamp: at } = message;
    if (author.id !== config.mudaeBotId) {
      if (!author.bot) {
        const user = message.member ? toGuildUser(message.member) : userProfile(author);
        rollers.noteCommand({ channelId, user, content, at });
      }
      return;
    }
    const refused = parseRollLimit(content);
    if (refused) {
      rollers.noteRefusal(channelId, refused, at);
    }
    const roll = rolls.noteRoll(
      message.id,
      message.embeds.map((embed) => embed.data),
    );
    if (roll) {
      const slashUser = message.interactionMetadata?.user;
      const user = slashUser
        ? await findProfile(message.guild, slashUser)
        : rollers.takeRoller(channelId, at);
      rollBatches.add(message.guildId, {
        at: new Date(at).toISOString(),
        user,
        characterId: roll.characterId,
        kakera: roll.kakeraValue,
      });
    }
  }

  function notePageGiftOffer(message: Message) {
    if (message.author.id !== config.mudaeBotId || !message.inGuild()) {
      return;
    }
    const offer = parsePageGiftOffer(message.content);
    if (offer) {
      pageGifts.noteOffer(message.channelId, offer, message.createdTimestamp);
    }
  }

  async function handleMudaeEdit(message: Message) {
    const at = happenedAt(message);
    if (message.author.id !== config.mudaeBotId || !message.inGuild()) {
      return;
    }
    const claim = rolls.claim(
      message.id,
      message.embeds.map((embed) => embed.data),
    );
    if (!claim) {
      return;
    }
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
    const result = await api.recordClaim(message.guildId, {
      user: toGuildUser(claimer),
      characterId: claim.characterId,
      kakera: claim.kakeraValue,
      at,
    });
    switch (result.status) {
      case "claimed":
        console.info("[claim]", { ...source, ...claim, claimerId: claimer.id });
        return;
      case "unknown-character":
        console.warn("[claim] the character is not in the catalog", { ...source, ...claim });
        await reply(message, formatUnknownCharacter(claim));
    }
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
      at: happenedAt(message),
    });
    console.info("[divorce]", { messageId: message.id, ...divorce, changes });
    await replyUnmatched(message, `The divorce by **${divorce.username}**`, changes.unknown);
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
      at: happenedAt(message),
    });
    console.info("[gift]", { messageId: message.id, ...gift, changes });
    await replyUnmatched(message, `The gift to **${recipient.user.username}**`, changes.unknown);
  }

  async function handlePageGift(message: GuildMessage, gift: PageGift) {
    const giverUsername = pageGifts.takeGiver(message.channelId, gift, message.createdTimestamp);
    const recipient = await message.guild.members.fetch(gift.recipientId).catch(() => null);
    if (!recipient) {
      console.warn("[gift] the recipient is not a member", { messageId: message.id, ...gift });
      return;
    }
    const giver = giverUsername && (await findMember(message.guild, giverUsername));
    if (!giver) {
      console.warn("[gift] the pages' giver is unknown", {
        messageId: message.id,
        ...gift,
        giverUsername,
      });
      await reply(message, formatUnknownGiver(gift, recipient.user.username));
      return;
    }
    const changes = await api.recordPageGift(message.guildId, {
      giverId: giver.id,
      recipient: toGuildUser(recipient),
      pages: gift.pages,
      at: happenedAt(message),
    });
    console.info("[gift]", { messageId: message.id, ...gift, giverId: giver.id, changes });
    await replyUnmatched(
      message,
      `The gift from **${giver.user.username}** to **${recipient.user.username}**`,
      changes.unknown,
    );
  }

  async function handleTrade(message: GuildMessage, trade: Trade) {
    const changes = await api.recordTrade(message.guildId, {
      sides: trade.sides,
      at: happenedAt(message),
    });
    console.info("[trade]", { messageId: message.id, ...trade, changes });
    await replyUnmatched(message, "The trade", changes.unknown);
  }

  // Returns whether the worker took the page.
  async function recordHaremPage(
    message: GuildMessage,
    target: HaremTarget,
    page: HaremPage,
  ): Promise<boolean> {
    const member = await message.guild.members.fetch(target.userId).catch(() => null);
    if (!member) {
      console.warn("[sync] the $mmkm's owner is not a member", { messageId: message.id, target });
      return false;
    }
    const accepted = await api.recordHaremPage(target.syncId, {
      user: toGuildUser(member),
      channelId: message.channelId,
      messageId: message.id,
      ...page,
    });
    console.info("[sync] $mmkm page", {
      messageId: message.id,
      ...target,
      page: page.page,
      pageCount: page.pageCount,
      characters: page.characters.length,
      accepted,
    });
    if (!accepted) {
      harems.forget(target.syncId);
    }
    return accepted;
  }

  async function handleHaremReply(message: Message) {
    if (message.author.id !== config.mudaeBotId || !message.inGuild() || !harems.isListening()) {
      return;
    }
    const page = parseHaremPage(message.embeds.map((embed) => embed.data));
    const reply =
      page &&
      harems.claimReply({
        guildId: message.guildId,
        channelId: message.channelId,
        messageId: message.id,
        at: message.createdTimestamp,
      });
    if (page && reply) {
      // Kept until the $mmkm parser has been checked against real harems.
      console.info("[sync] $mmkm reply", { messageId: message.id, embeds: message.embeds });
      if (await recordHaremPage(message, reply.target, page)) {
        await reactToHaremCommand(message, reply.commandId);
      }
    }
  }

  async function handleHaremEdit(message: Message) {
    const target = harems.tracked(message.id);
    if (!target || !message.inGuild()) {
      return;
    }
    const page = parseHaremPage(message.embeds.map((embed) => embed.data));
    if (page) {
      await recordHaremPage(message, target, page);
    } else {
      console.warn("[sync] unrecognised $mmkm page", {
        messageId: message.id,
        embeds: message.embeds,
      });
    }
  }

  function noteHaremCommand(message: Message) {
    if (message.author.bot || !message.inGuild()) {
      return;
    }
    const noted = harems.noteCommand({
      guildId: message.guildId,
      channelId: message.channelId,
      messageId: message.id,
      userId: message.author.id,
      content: message.content,
      at: message.createdTimestamp,
    });
    if (noted) {
      console.info("[sync] $mmkm sent", { messageId: message.id, userId: message.author.id });
    }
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
      case "page-gift":
        return handlePageGift(message, change);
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
        exitForRestart("Failed to sync guild registrations", error);
      });
  });

  client.on(Events.GuildCreate, (guild) => {
    console.info("[registrations] joined guild", { guildId: guild.id, name: guild.name });
    registrations.add(guild.id).catch((error: unknown) => {
      exitForRestart(`Failed to register guild ${guild.id}`, error);
    });
  });

  client.on(Events.GuildDelete, (guild) => {
    if (!guild.available) {
      return;
    }
    console.info("[registrations] left guild", { guildId: guild.id });
    registrations.remove(guild.id).catch((error: unknown) => {
      exitForRestart(`Failed to unregister guild ${guild.id}`, error);
    });
  });

  client.on(Events.MessageUpdate, (_oldMessage, newMessage) => {
    handleHaremEdit(newMessage).catch((error: unknown) => {
      console.error("Failed to read a $mmkm page:", error);
    });
    // Mudae may post the end of a divorce, gift or trade by editing its confirmation prompt.
    handleMudaeMessage(newMessage).catch((error: unknown) => {
      console.error("Failed to handle a Mudae divorce, gift or trade:", error);
    });
    handleMudaeEdit(newMessage).catch((error: unknown) => {
      console.error("Failed to handle Mudae claim:", error);
    });
  });

  client.on(Events.MessageCreate, (message) => {
    noteHaremCommand(message);
    noteRoll(message).catch((error: unknown) => {
      console.error("Failed to note a roll:", error);
    });
    notePageGiftOffer(message);
    handleHaremReply(message).catch((error: unknown) => {
      console.error("Failed to read a $mmkm:", error);
    });
    handleMudaeMessage(message).catch((error: unknown) => {
      console.error("Failed to handle a Mudae divorce, gift or trade:", error);
    });
  });

  client.on(Events.Error, (error) => {
    console.error("Discord client error:", error);
  });

  // discord.js reconnects to the gateway on its own, except after a close it cannot recover from.
  client.on(Events.ShardDisconnect, (event, shardId) => {
    exitForRestart(`Discord gateway shard ${shardId} closed with ${event.code}`);
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      void rollBatches.flushAll().finally(() => {
        process.exit(0);
      });
    });
  }

  syncLink.start();
  await client.login(config.discordToken);
}
