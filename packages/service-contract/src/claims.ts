import { z } from "zod";

export const GuildUser = z.compile(
  z.object({
    userId: z.string(),
    username: z.string().min(1),
    displayName: z.string().min(1),
    avatarUrl: z.url({ protocol: /^https$/ }),
  }),
);
export type GuildUser = z.infer<typeof GuildUser>;

export const RecordClaimParams = z.compile(z.object({ guildId: z.string() }));
export type RecordClaimParams = z.infer<typeof RecordClaimParams>;

export const RecordClaimRequest = z.compile(
  z.object({
    user: GuildUser,
    characterId: z.string().regex(/^\d+$/, "must be a Mudae character ID"),
  }),
);
export type RecordClaimRequest = z.infer<typeof RecordClaimRequest>;

export const OwnedCharacter = z.compile(
  z.object({
    characterId: z.string(),
    name: z.string(),
    uniqueName: z.string(),
    series: z.string(),
    ownerId: z.string(),
    claimedAt: z.iso.datetime(),
    imageUrl: z.url().nullable(),
  }),
);
export type OwnedCharacter = z.infer<typeof OwnedCharacter>;

export const RecordClaimResponse = z.compile(
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("claimed"), character: OwnedCharacter }),
    z.object({ status: z.literal("unknown-character") }),
  ]),
);
export type RecordClaimResponse = z.infer<typeof RecordClaimResponse>;
