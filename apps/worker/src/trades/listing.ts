import type { Trade, TradingRoom } from "@mudae-watcher/api-contract";

import { isoTime } from "../guilds/collection-character.ts";
import { guild } from "../guilds/guild.ts";
import type { TradeEntry } from "./trade-index.ts";
import { tradeObject } from "./trade.ts";
import { tradingRoom } from "./trading-room.ts";

export async function readEntry(env: Env, entry: TradeEntry): Promise<Trade | null> {
  const trade = await tradeObject(env, entry.tradeId).get();
  return trade
    ? {
        ...trade,
        completedAt: isoTime(entry.completedAt),
        cancelled: entry.cancelled && {
          at: new Date(entry.cancelled.at).toISOString(),
          userId: entry.cancelled.userId,
        },
      }
    : null;
}

export async function findTrade(env: Env, guildId: string, tradeId: string): Promise<Trade | null> {
  const entry = await guild(env, guildId).getTrade(tradeId);
  return entry ? readEntry(env, entry) : null;
}

export async function listTrades(
  env: Env,
  guildId: string,
  userId: string,
): Promise<{ trades: Array<Trade>; rooms: Array<TradingRoom> }> {
  const store = guild(env, guildId);
  const [entries, openRooms] = await Promise.all([
    store.tradesOf(userId),
    store.openRoomsOf(userId),
  ]);
  const [trades, rooms] = await Promise.all([
    Promise.all(entries.map((entry) => readEntry(env, entry))),
    Promise.all(openRooms.map(({ roomId }) => tradingRoom(env, roomId).get())),
  ]);
  return {
    trades: trades.filter((trade) => trade !== null),
    rooms: rooms.filter((room) => room !== null),
  };
}
