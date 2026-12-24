import type {
  Announcement,
  TradeCharacter,
  TradeKind,
  TradePerson,
} from "@mudae-watcher/api-contract";
import type { GuildUser } from "@mudae-watcher/service-contract";

import type { OwnedCharacter } from "../guilds/guild.ts";
import { guild } from "../guilds/guild.ts";
import { announceTrade } from "./announce.ts";
import type { TradeRecord } from "./trade.ts";
import { tradeObject } from "./trade.ts";

export const TRADE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type NewTrade = {
  id: string;
  guildId: string;
  kind: TradeKind;
  proposerId: string;
  partnerId: string;
  gives: ReadonlyArray<string>;
  wants: ReadonlyArray<string>;
};

export type CreatedTrade =
  | { ok: true; trade: TradeRecord }
  | { ok: false; reason: "unknown-member" | "characters-gone" };

export function toTradePerson(user: GuildUser): TradePerson {
  return {
    id: user.userId,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
  };
}

export function toTradeCharacter(character: OwnedCharacter): TradeCharacter {
  return {
    id: character.characterId,
    name: character.name,
    uniqueName: character.uniqueName,
    series: character.series,
    imageUrl: character.imageUrl,
    kakera: character.kakera,
  };
}

export async function createTrade(env: Env, trade: NewTrade): Promise<CreatedTrade> {
  const { id, guildId, proposerId, partnerId } = trade;
  const gives = [...new Set(trade.gives)];
  const wants = [...new Set(trade.wants)];
  const store = guild(env, guildId);
  const [proposer, partner, given, wanted] = await Promise.all([
    store.getUser(proposerId),
    store.getUser(partnerId),
    store.ownedCharacters(proposerId, gives),
    store.ownedCharacters(partnerId, wants),
  ]);
  if (!proposer || !partner) {
    return { ok: false, reason: "unknown-member" };
  }
  if (given.length !== gives.length || wanted.length !== wants.length) {
    return { ok: false, reason: "characters-gone" };
  }
  const createdAt = Date.now();
  const expiresAt = createdAt + TRADE_TTL_MS;
  const record: TradeRecord = {
    id,
    kind: trade.kind,
    proposer: { person: toTradePerson(proposer), characters: given.map(toTradeCharacter) },
    partner: { person: toTradePerson(partner), characters: wanted.map(toTradeCharacter) },
    createdAt: new Date(createdAt).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    announcement: null,
  };
  await tradeObject(env, id).create(guildId, record);
  await store.addTrade({
    tradeId: id,
    proposerId,
    partnerId,
    proposerCharacters: gives,
    partnerCharacters: wants,
    createdAt,
    expiresAt,
    completedAt: null,
    cancelled: null,
  });
  return { ok: true, trade: record };
}

export async function publishTrade(
  env: Env,
  origin: string,
  guildId: string,
  trade: TradeRecord,
): Promise<Announcement> {
  const announcement = await announceTrade(env, origin, guildId, trade);
  await tradeObject(env, trade.id).setAnnouncement(announcement);
  return announcement;
}
