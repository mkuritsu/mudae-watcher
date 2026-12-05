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

export const ClaimedCharacter = z.compile(
  z.object({
    characterId: z.string().regex(/^\d+$/, "must be a Mudae character ID"),
    name: z.string().min(1),
    series: z.string().min(1),
  }),
);
export type ClaimedCharacter = z.infer<typeof ClaimedCharacter>;

export const RecordClaimParams = z.compile(z.object({ guildId: z.string() }));
export type RecordClaimParams = z.infer<typeof RecordClaimParams>;

export const RecordClaimRequest = z.compile(
  z.object({ user: GuildUser, character: ClaimedCharacter }),
);
export type RecordClaimRequest = z.infer<typeof RecordClaimRequest>;

export const OwnedCharacter = z.compile(
  z.object({
    characterId: z.string(),
    name: z.string(),
    series: z.string(),
    ownerId: z.string(),
    claimedAt: z.iso.datetime(),
    imageUrl: z.url().nullable(),
  }),
);
export type OwnedCharacter = z.infer<typeof OwnedCharacter>;

export const RecordClaimResponse = z.compile(z.object({ character: OwnedCharacter }));
export type RecordClaimResponse = z.infer<typeof RecordClaimResponse>;
