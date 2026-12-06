import { z } from "zod";

import { GuildUser } from "./claims.ts";

// A collection the website asked to sync: the bot reads the next `$mm` of `userId`'s harem that
// `requesterId` sends (a bare `$mm` when they are the owner, `$mm @owner` otherwise).
export const ListeningSync = z.compile(
  z.object({
    syncId: z.string(),
    guildId: z.string(),
    userId: z.string(),
    requesterId: z.string(),
  }),
);
export type ListeningSync = z.infer<typeof ListeningSync>;

// Sent to the bot over `GET /bot/syncs/socket` on connect and whenever the list changes.
export const BotSyncMessage = z.compile(
  z.object({ type: z.literal("listening"), syncs: z.array(ListeningSync) }),
);
export type BotSyncMessage = z.infer<typeof BotSyncMessage>;

export const SyncParams = z.compile(z.object({ syncId: z.string() }));
export type SyncParams = z.infer<typeof SyncParams>;

// One page of a `$mm`, sent with the harem's owner as `user`: Mudae edits the same message as the user turns its pages. `imageUrl` is the
// embed's thumbnail, shown on the website while the pages are read.
export const RecordHaremPageRequest = z.compile(
  z.object({
    user: GuildUser,
    channelId: z.string(),
    messageId: z.string(),
    page: z.int().min(1),
    pageCount: z.int().min(1),
    names: z.array(z.string().min(1)),
    imageUrl: z.url({ protocol: /^https$/ }).nullish(),
  }),
);
export type RecordHaremPageRequest = z.infer<typeof RecordHaremPageRequest>;

// `accepted` is false once the sync no longer listens (finished, cancelled or expired).
export const RecordHaremPageResponse = z.compile(z.object({ accepted: z.boolean() }));
export type RecordHaremPageResponse = z.infer<typeof RecordHaremPageResponse>;
