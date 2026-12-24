import { z } from "zod";

export const MAX_TRADE_CHARACTERS = 20;
export const MAX_CHAT_MESSAGE_LENGTH = 500;

export const TradeCharacter = z.compile(
  z.object({
    id: z.string(),
    name: z.string(),
    uniqueName: z.string(),
    series: z.string(),
    imageUrl: z.url(),
    kakera: z.int().min(0).nullable(),
  }),
);
export type TradeCharacter = z.infer<typeof TradeCharacter>;

export const TradePerson = z.compile(
  z.object({
    id: z.string(),
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.url(),
  }),
);
export type TradePerson = z.infer<typeof TradePerson>;

export const TradeSide = z.compile(
  z.object({ person: TradePerson, characters: z.array(TradeCharacter) }),
);
export type TradeSide = z.infer<typeof TradeSide>;

export const Announcement = z.compile(z.enum(["sent", "no-channel", "failed"]).nullable());
export type Announcement = z.infer<typeof Announcement>;

export const TRADE_KINDS = ["offline", "online"] as const;
export type TradeKind = (typeof TRADE_KINDS)[number];

export const Trade = z.compile(
  z.object({
    id: z.string(),
    kind: z.enum(TRADE_KINDS),
    proposer: TradeSide,
    partner: TradeSide,
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(),
    cancelled: z.object({ at: z.iso.datetime(), userId: z.string() }).nullable(),
    announcement: Announcement,
  }),
);
export type Trade = z.infer<typeof Trade>;

export const TradingRoomSide = z.compile(
  z.object({
    person: TradePerson,
    characters: z.array(TradeCharacter),
    accepted: z.boolean(),
    online: z.boolean(),
  }),
);
export type TradingRoomSide = z.infer<typeof TradingRoomSide>;

export const TRADE_COUNTDOWN_MS = 3000;

export const TradingRoom = z.compile(
  z.object({
    id: z.string(),
    proposer: TradingRoomSide,
    partner: TradingRoomSide,
    revision: z.int().min(0),
    tradeInMs: z.int().min(0).nullable(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    announcement: Announcement,
  }),
);
export type TradingRoom = z.infer<typeof TradingRoom>;

export const ChatMessage = z.compile(
  z.object({
    id: z.int(),
    userId: z.string(),
    text: z.string(),
    sentAt: z.iso.datetime(),
  }),
);
export type ChatMessage = z.infer<typeof ChatMessage>;

export const RoomCommand = z.compile(
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("add"), characterId: z.string() }),
    z.object({ type: z.literal("remove"), characterId: z.string() }),
    z.object({ type: z.literal("accept"), revision: z.int().min(0) }),
    z.object({ type: z.literal("withdraw") }),
    z.object({ type: z.literal("cancel") }),
    z.object({
      type: z.literal("say"),
      text: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_LENGTH),
    }),
  ]),
);
export type RoomCommand = z.infer<typeof RoomCommand>;

export const RoomProblem = z.compile(
  z.enum(["not-yours", "offer-full", "characters-gone", "error"]),
);
export type RoomProblem = z.infer<typeof RoomProblem>;

export const RoomEvent = z.compile(
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("room"), room: TradingRoom }),
    z.object({ type: z.literal("messages"), messages: z.array(ChatMessage) }),
    z.object({ type: z.literal("problem"), problem: RoomProblem }),
    z.object({ type: z.literal("agreed"), tradeId: z.string() }),
    z.object({ type: z.literal("cancelled") }),
    z.object({ type: z.literal("closed") }),
  ]),
);
export type RoomEvent = z.infer<typeof RoomEvent>;

export const TradeChannel = z.compile(
  z.object({ id: z.string(), name: z.string(), parentName: z.string().optional() }),
);
export type TradeChannel = z.infer<typeof TradeChannel>;

export const ListTradesResponse = z.compile(
  z.object({
    trades: z.array(Trade),
    rooms: z.array(TradingRoom),
    channel: TradeChannel.nullable(),
  }),
);
export type ListTradesResponse = z.infer<typeof ListTradesResponse>;

const userId = z.string().regex(/^\d+$/);
const characterIds = z.array(z.string()).min(1).max(MAX_TRADE_CHARACTERS);

export const CreateTradeRequest = z.compile(
  z.object({ partnerId: userId, gives: characterIds, wants: characterIds }),
);
export type CreateTradeRequest = z.infer<typeof CreateTradeRequest>;

export const TradeResponse = z.compile(z.object({ trade: Trade }));
export type TradeResponse = z.infer<typeof TradeResponse>;

export const OpenTradingRoomRequest = z.compile(z.object({ partnerId: userId }));
export type OpenTradingRoomRequest = z.infer<typeof OpenTradingRoomRequest>;

export const TradingRoomResponse = z.compile(z.object({ room: TradingRoom }));
export type TradingRoomResponse = z.infer<typeof TradingRoomResponse>;

export const ListTradeChannelsResponse = z.compile(z.object({ channels: z.array(TradeChannel) }));
export type ListTradeChannelsResponse = z.infer<typeof ListTradeChannelsResponse>;

export const SetTradeChannelRequest = z.compile(z.object({ channelId: z.string().nullable() }));
export type SetTradeChannelRequest = z.infer<typeof SetTradeChannelRequest>;

export const TradeChannelResponse = z.compile(z.object({ channel: TradeChannel.nullable() }));
export type TradeChannelResponse = z.infer<typeof TradeChannelResponse>;
