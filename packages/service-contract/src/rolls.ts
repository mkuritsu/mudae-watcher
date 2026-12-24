import { z } from "zod";

import { CharacterId, GuildUser, Kakera } from "./claims.ts";

export const MAX_ROLLS_PER_REQUEST = 100;

export const Roll = z.compile(
  z.object({
    at: z.iso.datetime(),
    user: GuildUser.nullable(),
    characterId: CharacterId,
    kakera: Kakera,
  }),
);
export type Roll = z.infer<typeof Roll>;

export const RecordRollsRequest = z.compile(
  z.object({ rolls: z.array(Roll).min(1).max(MAX_ROLLS_PER_REQUEST) }),
);
export type RecordRollsRequest = z.infer<typeof RecordRollsRequest>;

export const RecordRollsResponse = z.compile(z.object({ recorded: z.int().min(0) }));
export type RecordRollsResponse = z.infer<typeof RecordRollsResponse>;
