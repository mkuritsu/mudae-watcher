import { z } from "zod";

export type TradeEntry = {
  tradeId: string;
  proposerId: string;
  partnerId: string;
  proposerCharacters: Array<string>;
  partnerCharacters: Array<string>;
  createdAt: number;
  expiresAt: number;
  completedAt: number | null;
  cancelled: { at: number; userId: string } | null;
};

export type RoomEntry = {
  roomId: string;
  proposerId: string;
  partnerId: string;
  createdAt: number;
  expiresAt: number;
};

type TradeRow = {
  trade_id: string;
  proposer_id: string;
  partner_id: string;
  proposer_characters: string;
  partner_characters: string;
  created_at: number;
  expires_at: number;
  completed_at: number | null;
  cancelled_at: number | null;
  cancelled_by: string | null;
};

type RoomRow = {
  room_id: string;
  proposer_id: string;
  partner_id: string;
  created_at: number;
  expires_at: number;
};

const TRADE_COLUMNS =
  "trade_id, proposer_id, partner_id, proposer_characters, partner_characters, created_at, expires_at, completed_at, cancelled_at, cancelled_by";
const ROOM_COLUMNS = "room_id, proposer_id, partner_id, created_at, expires_at";
const MAX_LISTED_TRADES = 50;

const CharacterIds = z.compile(z.array(z.string()));

function toTrade(row: TradeRow): TradeEntry {
  return {
    tradeId: row.trade_id,
    proposerId: row.proposer_id,
    partnerId: row.partner_id,
    proposerCharacters: CharacterIds.parse(JSON.parse(row.proposer_characters)),
    partnerCharacters: CharacterIds.parse(JSON.parse(row.partner_characters)),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    completedAt: row.completed_at,
    cancelled:
      row.cancelled_at === null || row.cancelled_by === null
        ? null
        : { at: row.cancelled_at, userId: row.cancelled_by },
  };
}

function toRoom(row: RoomRow): RoomEntry {
  return {
    roomId: row.room_id,
    proposerId: row.proposer_id,
    partnerId: row.partner_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export class TradeIndex {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  private get sql() {
    return this.storage.sql;
  }

  add(trade: TradeEntry): void {
    this.sql.exec(
      `INSERT OR REPLACE INTO trades (${TRADE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      trade.tradeId,
      trade.proposerId,
      trade.partnerId,
      JSON.stringify(trade.proposerCharacters),
      JSON.stringify(trade.partnerCharacters),
      trade.createdAt,
      trade.expiresAt,
      trade.completedAt,
      trade.cancelled?.at ?? null,
      trade.cancelled?.userId ?? null,
    );
  }

  get(tradeId: string): TradeEntry | undefined {
    const row = this.sql
      .exec<TradeRow>(`SELECT ${TRADE_COLUMNS} FROM trades WHERE trade_id = ?`, tradeId)
      .toArray()[0];
    return row && toTrade(row);
  }

  ofUser(userId: string, now: number): Array<TradeEntry> {
    return this.sql
      .exec<TradeRow>(
        `SELECT ${TRADE_COLUMNS} FROM trades
         WHERE (proposer_id = ?1 OR partner_id = ?1) AND expires_at > ?2
         ORDER BY completed_at IS NOT NULL OR cancelled_at IS NOT NULL, created_at DESC
         LIMIT ?3`,
        userId,
        now,
        MAX_LISTED_TRADES,
      )
      .toArray()
      .map(toTrade);
  }

  open(now: number): Array<TradeEntry> {
    return this.sql
      .exec<TradeRow>(
        `SELECT ${TRADE_COLUMNS} FROM trades
         WHERE completed_at IS NULL AND cancelled_at IS NULL AND expires_at > ?`,
        now,
      )
      .toArray()
      .map(toTrade);
  }

  complete(tradeIds: ReadonlyArray<string>, now: number): void {
    for (const tradeId of tradeIds) {
      this.sql.exec("UPDATE trades SET completed_at = ? WHERE trade_id = ?", now, tradeId);
    }
  }

  cancel(tradeId: string, userId: string, now: number, expiresAt: number): void {
    this.sql.exec(
      "UPDATE trades SET cancelled_at = ?, cancelled_by = ?, expires_at = ? WHERE trade_id = ?",
      now,
      userId,
      expiresAt,
      tradeId,
    );
  }

  remove(tradeId: string): void {
    this.sql.exec("DELETE FROM trades WHERE trade_id = ?", tradeId);
  }

  addRoom(room: RoomEntry): void {
    this.sql.exec(
      `INSERT INTO trading_rooms (${ROOM_COLUMNS}) VALUES (?, ?, ?, ?, ?)`,
      room.roomId,
      room.proposerId,
      room.partnerId,
      room.createdAt,
      room.expiresAt,
    );
  }

  getRoom(roomId: string): RoomEntry | undefined {
    const row = this.sql
      .exec<RoomRow>(`SELECT ${ROOM_COLUMNS} FROM trading_rooms WHERE room_id = ?`, roomId)
      .toArray()[0];
    return row && toRoom(row);
  }

  openRoomsOf(userId: string, now: number): Array<RoomEntry> {
    return this.sql
      .exec<RoomRow>(
        `SELECT ${ROOM_COLUMNS} FROM trading_rooms
         WHERE (proposer_id = ?1 OR partner_id = ?1) AND expires_at > ?2
         ORDER BY created_at DESC`,
        userId,
        now,
      )
      .toArray()
      .map(toRoom);
  }

  openRoomBetween(userId: string, otherId: string, now: number): RoomEntry | undefined {
    return this.openRoomsOf(userId, now).find(
      (room) => room.proposerId === otherId || room.partnerId === otherId,
    );
  }

  removeRoom(roomId: string): void {
    this.sql.exec("DELETE FROM trading_rooms WHERE room_id = ?", roomId);
  }
}
