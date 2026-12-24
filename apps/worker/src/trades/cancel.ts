import type { Trade } from "@mudae-watcher/api-contract";

import { guild } from "../guilds/guild.ts";
import { readEntry } from "./listing.ts";
import { tradeObject } from "./trade.ts";

export const CANCELLED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type CancelledTrade =
  | { ok: true; trade: Trade }
  | { ok: false; reason: "unknown-trade" | "completed" };

export async function cancelTrade(
  env: Env,
  guildId: string,
  tradeId: string,
  userId: string,
): Promise<CancelledTrade> {
  const entry = await guild(env, guildId).cancelTrade(tradeId, userId, CANCELLED_TTL_MS);
  if (entry?.completedAt) {
    return { ok: false, reason: "completed" };
  }
  if (entry) {
    await tradeObject(env, tradeId).expireAt(entry.expiresAt);
  }
  const trade = entry && (await readEntry(env, entry));
  return trade ? { ok: true, trade } : { ok: false, reason: "unknown-trade" };
}
