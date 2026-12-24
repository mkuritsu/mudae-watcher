import type { Announcement } from "@mudae-watcher/api-contract";
import { tradeCommands } from "@mudae-watcher/mudae-commands";
import type { BotRequest } from "@mudae-watcher/service-contract";

import { guild } from "../guilds/guild.ts";
import { syncs } from "../syncs/syncs.ts";
import type { TradeRecord } from "./trade.ts";

async function announce(
  env: Env,
  guildId: string,
  requestFor: (channelId: string) => BotRequest,
): Promise<NonNullable<Announcement>> {
  try {
    const channel = await guild(env, guildId).tradeChannel();
    if (!channel) {
      return "no-channel";
    }
    const answer = await syncs(env).askBot(requestFor(channel.id));
    return answer?.kind === "announced" ? "sent" : "failed";
  } catch (error: unknown) {
    console.error("Could not announce a trade:", error);
    return "failed";
  }
}

export function announceRoom(
  env: Env,
  origin: string,
  guildId: string,
  room: { id: string; proposerId: string; partnerId: string },
) {
  return announce(env, guildId, (channelId) => ({
    kind: "announce-room",
    guildId,
    channelId,
    proposerId: room.proposerId,
    partnerId: room.partnerId,
    url: new URL(`/servers/${guildId}/trading/rooms/${room.id}`, origin).href,
  }));
}

export function announceTrade(env: Env, origin: string, guildId: string, trade: TradeRecord) {
  return announce(env, guildId, (channelId) => ({
    kind: "announce-trade",
    guildId,
    channelId,
    proposerId: trade.proposer.person.id,
    partnerId: trade.partner.person.id,
    url: new URL(`/servers/${guildId}/trading/${trade.id}`, origin).href,
    agreed: trade.kind === "online",
    commands: tradeCommands(
      trade.partner.person.id,
      trade.proposer.characters.map(({ uniqueName }) => uniqueName),
      trade.partner.characters.map(({ uniqueName }) => uniqueName),
    ),
  }));
}
