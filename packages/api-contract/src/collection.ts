import { z } from "zod";

import { GENDERS } from "./gender.ts";

export const CollectionCharacter = z.compile(
  z.object({
    id: z.string(),
    name: z.string(),
    // Mudae's unique name, which its commands take ("Rem {DN}" where several share a name).
    uniqueName: z.string(),
    series: z.string(),
    // Null until the catalog knows it.
    gender: z.enum(GENDERS).nullable(),
    claimedAt: z.iso.datetime(),
    imageUrl: z.url().nullable(),
    // The character's kakera value in this guild, as Mudae last showed it (on a claim or a sync),
    // and when that was. Null until one was seen.
    kakera: z.int().min(0).nullable(),
    kakeraUpdatedAt: z.iso.datetime().nullable(),
  }),
);
export type CollectionCharacter = z.infer<typeof CollectionCharacter>;

// A member's characters in one guild, sorted by name.
export const GetCollectionResponse = z.compile(
  z.object({ characters: z.array(CollectionCharacter) }),
);
export type GetCollectionResponse = z.infer<typeof GetCollectionResponse>;
