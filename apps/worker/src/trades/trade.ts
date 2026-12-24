import type { Announcement, Trade as TradeDetails } from "@mudae-watcher/api-contract";
import { DurableObject } from "cloudflare:workers";

import { guild } from "../guilds/guild.ts";

export type TradeRecord = Omit<TradeDetails, "completedAt" | "cancelled">;

type StoredTrade = { guildId: string; trade: TradeRecord };

const TRADE_KEY = "trade";

export class Trade extends DurableObject<Env> {
  async create(guildId: string, trade: TradeRecord): Promise<void> {
    this.ctx.storage.kv.put(TRADE_KEY, { guildId, trade } satisfies StoredTrade);
    await this.ctx.storage.setAlarm(Date.parse(trade.expiresAt));
  }

  get(): TradeRecord | undefined {
    return this.stored()?.trade;
  }

  setAnnouncement(announcement: Announcement): void {
    const stored = this.stored();
    if (stored) {
      this.ctx.storage.kv.put(TRADE_KEY, {
        ...stored,
        trade: { ...stored.trade, announcement },
      } satisfies StoredTrade);
    }
  }

  async expireAt(expiresAt: number): Promise<void> {
    const stored = this.stored();
    if (stored) {
      const trade = { ...stored.trade, expiresAt: new Date(expiresAt).toISOString() };
      this.ctx.storage.kv.put(TRADE_KEY, { ...stored, trade } satisfies StoredTrade);
      await this.ctx.storage.setAlarm(expiresAt);
    }
  }

  override async alarm(): Promise<void> {
    const stored = this.stored();
    if (stored) {
      await guild(this.env, stored.guildId).removeTrade(stored.trade.id);
    }
    await this.ctx.storage.deleteAll();
  }

  private stored(): StoredTrade | undefined {
    return this.ctx.storage.kv.get<StoredTrade>(TRADE_KEY);
  }
}

export function tradeObject(env: Env, tradeId: string) {
  return env.TRADES.getByName(tradeId);
}
