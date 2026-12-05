import { z } from "zod";

export const CollectionCharacter = z.object({
  id: z.string(),
  name: z.string(),
  series: z.string(),
  claimedAt: z.iso.datetime(),
  imageUrl: z.url().nullable(),
});
export type CollectionCharacter = z.infer<typeof CollectionCharacter>;

// The logged-in user's characters in one guild, sorted by name.
export const GetCollectionResponse = z.object({ characters: z.array(CollectionCharacter) });
export type GetCollectionResponse = z.infer<typeof GetCollectionResponse>;
