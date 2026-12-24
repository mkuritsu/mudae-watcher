import type { TradeCharacter, TradingRoom, TradingRoomSide } from "@mudae-watcher/api-contract";
import { TRADE_COUNTDOWN_MS } from "@mudae-watcher/api-contract";

export const ROOM_TTL_MS = 60 * 60 * 1000;

export type RoomSide = Omit<TradingRoomSide, "online">;

export type RoomRecord = Omit<TradingRoom, "proposer" | "partner" | "tradeInMs"> & {
  guildId: string;
  origin: string;
  tradeAt: string | null;
  proposer: RoomSide;
  partner: RoomSide;
};

export type SideName = "proposer" | "partner";

export function sideOf(room: RoomRecord, userId: string): SideName | null {
  if (room.proposer.person.id === userId) {
    return "proposer";
  }
  return room.partner.person.id === userId ? "partner" : null;
}

export function withOffers(
  room: RoomRecord,
  offers: Partial<Record<SideName, Array<TradeCharacter>>>,
): RoomRecord {
  const { proposer, partner } = room;
  return {
    ...room,
    tradeAt: null,
    revision: room.revision + 1,
    proposer: {
      ...proposer,
      characters: offers.proposer ?? proposer.characters,
      accepted: false,
    },
    partner: { ...partner, characters: offers.partner ?? partner.characters, accepted: false },
  };
}

export function withAccepted(
  room: RoomRecord,
  side: SideName,
  accepted: boolean,
  now: number,
): RoomRecord {
  const next = { ...room, [side]: { ...room[side], accepted } };
  const agreed = next.proposer.accepted && next.partner.accepted;
  return { ...next, tradeAt: agreed ? new Date(now + TRADE_COUNTDOWN_MS).toISOString() : null };
}

export function canAccept(room: RoomRecord, side: SideName, revision: number): boolean {
  return (
    !room[side].accepted &&
    room.revision === revision &&
    room.proposer.characters.length > 0 &&
    room.partner.characters.length > 0
  );
}

export function dueAt(room: RoomRecord): number {
  return Date.parse(room.tradeAt ?? room.expiresAt);
}

export function toTradingRoom(
  { guildId: _guildId, origin: _origin, tradeAt, proposer, partner, ...room }: RoomRecord,
  isOnline: (userId: string) => boolean,
  now: number,
): TradingRoom {
  return {
    ...room,
    tradeInMs: tradeAt === null ? null : Math.max(0, Date.parse(tradeAt) - now),
    proposer: { ...proposer, online: isOnline(proposer.person.id) },
    partner: { ...partner, online: isOnline(partner.person.id) },
  };
}
