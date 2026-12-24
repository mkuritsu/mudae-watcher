import { z } from "zod";

import { GuildUser, OwnedCharacter } from "./claims.ts";

const characterNames = z.array(z.string().min(1)).min(1);
const at = z.iso.datetime();

export const GuildParams = z.compile(z.object({ guildId: z.string() }));
export type GuildParams = z.infer<typeof GuildParams>;

export const RecordDivorceRequest = z.compile(
  z.object({ userId: z.string(), characterName: z.string().min(1), at }),
);
export type RecordDivorceRequest = z.infer<typeof RecordDivorceRequest>;

export const RecordGiftRequest = z.compile(z.object({ recipient: GuildUser, characterNames, at }));
export type RecordGiftRequest = z.infer<typeof RecordGiftRequest>;

// `pages`: pages of the giver's `$mm`, counted from 1, which Mudae gives without naming characters.
export const RecordPageGiftRequest = z.compile(
  z.object({
    giverId: z.string(),
    recipient: GuildUser,
    pages: z.array(z.int().min(1)).min(1),
    at,
  }),
);
export type RecordPageGiftRequest = z.infer<typeof RecordPageGiftRequest>;

// Each side lists the characters one party gives to the other.
export const RecordTradeRequest = z.compile(
  z.object({ sides: z.tuple([z.array(z.string().min(1)), z.array(z.string().min(1))]), at }),
);
export type RecordTradeRequest = z.infer<typeof RecordTradeRequest>;

// `unknown` lists the names that matched no stored character, or more than one, and the given pages
// ("page 3") past the end of the giver's stored collection.
const ownershipChanges = z.object({
  moved: z.array(OwnedCharacter),
  removed: z.array(OwnedCharacter),
  unknown: z.array(z.string()),
});
export const OwnershipChanges = z.compile(ownershipChanges);
export type OwnershipChanges = z.infer<typeof OwnershipChanges>;

export const RecordTradeResponse = z.compile(
  ownershipChanges.extend({ completedTrades: z.int().min(0) }),
);
export type RecordTradeResponse = z.infer<typeof RecordTradeResponse>;
