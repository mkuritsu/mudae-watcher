import { z } from "zod";

// Why a sync ended without changing the collection.
export const SyncFailure = z.enum([
  // The user sent no `$mm` within five minutes of starting the sync.
  "not-sent",
  // The user stopped turning the pages of their `$mm`.
  "expired",
  // Looking the names up on mudae.net took too long.
  "timed-out",
  // Some names matched no character on mudae.net (`names` lists the first ones).
  "not-found",
  // mudae.net could not be searched for some names (`names` lists the first ones).
  "lookup-failed",
  // The characters could not be saved.
  "error",
]);
export type SyncFailure = z.infer<typeof SyncFailure>;

// `harem`: the user's own `$mm`, which replaces their collection. `list`: names typed in by
// someone who manages the server, added to a member's collection.
export const SyncKind = z.enum(["harem", "list"]);
export type SyncKind = z.infer<typeof SyncKind>;

const progress = {
  id: z.string(),
  kind: SyncKind,
  userId: z.string(),
  requestedBy: z.string(),
  startedAt: z.iso.datetime(),
};

export const Sync = z.discriminatedUnion("status", [
  z.object({ ...progress, status: z.literal("waiting"), expiresAt: z.iso.datetime() }),
  z.object({
    ...progress,
    status: z.literal("reading"),
    expiresAt: z.iso.datetime(),
    pagesRead: z.int(),
    pageCount: z.int(),
  }),
  z.object({
    ...progress,
    status: z.literal("resolving"),
    resolved: z.int(),
    total: z.int(),
    // Set while mudae.net asked to slow down and every lookup waits.
    pausedUntil: z.iso.datetime().nullable(),
  }),
  z.object({
    ...progress,
    status: z.literal("done"),
    added: z.int(),
    removed: z.int(),
    total: z.int(),
  }),
  z.object({
    ...progress,
    status: z.literal("failed"),
    reason: SyncFailure,
    names: z.array(z.string()),
    nameCount: z.int(),
  }),
]);
export type Sync = z.infer<typeof Sync>;

// Sent over `GET /api/guilds/:guildId/syncs/socket` on connect and after every change: the
// syncs of the logged-in user's collection and those they started for someone else.
export const SyncEvent = z.object({ type: z.literal("syncs"), syncs: z.array(Sync) });
export type SyncEvent = z.infer<typeof SyncEvent>;

export const StartSyncResponse = z.object({ sync: Sync });
export type StartSyncResponse = z.infer<typeof StartSyncResponse>;

export const MAX_ADDED_CHARACTERS = 10_000;

export const AddCharactersRequest = z.object({
  userId: z.string(),
  names: z.array(z.string().trim().min(1)).min(1).max(MAX_ADDED_CHARACTERS),
});
export type AddCharactersRequest = z.infer<typeof AddCharactersRequest>;

export const Member = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.url(),
});
export type Member = z.infer<typeof Member>;

// The server's members who play Mudae, sorted by display name.
export const ListMembersResponse = z.object({ members: z.array(Member) });
export type ListMembersResponse = z.infer<typeof ListMembersResponse>;
