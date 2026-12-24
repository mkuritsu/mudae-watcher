import type { Trade, TradeCharacter, TradeSide } from "@mudae-watcher/api-contract";
import { MAX_TRADE_CHARACTERS } from "@mudae-watcher/api-contract";

export type OfferedCharacter = Omit<TradeCharacter, "imageUrl"> & { imageUrl: string | null };

export const SLOTS_PER_ROW = 4;

const DAY = 24 * 60 * 60_000;
const countdown = new Intl.RelativeTimeFormat("en");

export function isOpen({ completedAt, cancelled }: Pick<Trade, "completedAt" | "cancelled">) {
  return completedAt === null && cancelled === null;
}

export function isFull(offer: ReadonlyArray<OfferedCharacter>): boolean {
  return offer.length >= MAX_TRADE_CHARACTERS;
}

export function toggleOffered<T extends OfferedCharacter>(
  offer: ReadonlyArray<T>,
  character: T,
): Array<T> {
  if (offer.some(({ id }) => id === character.id)) {
    return offer.filter(({ id }) => id !== character.id);
  }
  return isFull(offer) ? [...offer] : [...offer, character];
}

export function emptySlots(count: number, atLeast = 0): number {
  const rows = Math.max(1, Math.ceil((count + atLeast) / SLOTS_PER_ROW));
  return rows * SLOTS_PER_ROW - count;
}

export function viewSides<T extends Pick<TradeSide, "person">>(
  trade: { proposer: T; partner: T },
  viewerId: string,
): { first: T; second: T; involved: boolean } {
  const { proposer, partner } = trade;
  return partner.person.id === viewerId
    ? { first: partner, second: proposer, involved: true }
    : { first: proposer, second: partner, involved: proposer.person.id === viewerId };
}

export function tradeTitle(trade: Pick<Trade, "proposer" | "partner">, viewerId: string): string {
  const { first, second, involved } = viewSides(trade, viewerId);
  return involved
    ? `Trade with ${second.person.displayName}`
    : `${first.person.displayName} and ${second.person.displayName}’s trade`;
}

export function timeUntil(expiresAt: string, now: number): string {
  return countdown.format(Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / DAY)), "day");
}

export function stillOwned<T extends OfferedCharacter>(
  offer: ReadonlyArray<OfferedCharacter>,
  collection: ReadonlyArray<T>,
): Array<T> {
  const owned = new Map(collection.map((character) => [character.id, character]));
  return offer.flatMap(({ id }) => owned.get(id) ?? []);
}
