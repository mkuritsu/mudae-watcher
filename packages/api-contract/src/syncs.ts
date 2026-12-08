import { z } from "zod";

import { CollectionCharacter } from "./collection.ts";

// Why a sync ended without changing the collection.
export const SyncFailure = z.compile(
  z.enum([
    // The user sent no `$mmkm` within five minutes of starting the sync.
    "not-sent",
    // The user stopped turning the pages of their `$mmkm`.
    "expired",
    // Not one name of the `$mmkm` matched a character of the catalog (`missing` lists them).
    "not-found",
    // The characters could not be saved.
    "error",
  ]),
);
export type SyncFailure = z.infer<typeof SyncFailure>;

const progress = {
  id: z.string(),
  // Whose collection it changes.
  userId: z.string(),
  // Who sends the `$mmkm`: the owner (a bare `$mmkm`) or another member (`$mmkm @owner`).
  requesterId: z.string(),
  startedAt: z.iso.datetime(),
};

// A sync reads a member's `$mmkm` and makes their collection exactly what it lists. Names that match
// no character of the catalog, or several, are left out and listed in `missing`.
export const Sync = z.compile(
  z.discriminatedUnion("status", [
    z.object({ ...progress, status: z.literal("waiting"), expiresAt: z.iso.datetime() }),
    z.object({
      ...progress,
      status: z.literal("reading"),
      expiresAt: z.iso.datetime(),
      pagesRead: z.int(),
      pageCount: z.int(),
      // The thumbnail of the `$mmkm` page read last.
      imageUrl: z.url().nullable(),
    }),
    // Names are matched and saved a few at a time: `processed` of `total` so far.
    z.object({
      ...progress,
      status: z.literal("saving"),
      processed: z.int(),
      total: z.int(),
      added: z.int(),
      missingCount: z.int(),
      imageUrl: z.url().nullable(),
    }),
    z.object({
      ...progress,
      status: z.literal("done"),
      added: z.int(),
      removed: z.int(),
      total: z.int(),
      missing: z.array(z.string()),
    }),
    z.object({
      ...progress,
      status: z.literal("failed"),
      reason: SyncFailure,
      missing: z.array(z.string()),
    }),
  ]),
);
export type Sync = z.infer<typeof Sync>;

// Sent over `GET /api/guilds/:guildId/members/:userId/syncs/socket`. `syncs`: on connect and after
// every change, the syncs the logged-in user started of that member's collection (anyone else's are
// never shown). `characters`: while any sync of the collection saves, the characters it just added.
export const SyncEvent = z.compile(
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("syncs"), syncs: z.array(Sync) }),
    z.object({
      type: z.literal("characters"),
      syncId: z.string(),
      characters: z.array(CollectionCharacter),
    }),
  ]),
);
export type SyncEvent = z.infer<typeof SyncEvent>;

export const StartSyncResponse = z.compile(z.object({ sync: Sync }));
export type StartSyncResponse = z.infer<typeof StartSyncResponse>;
