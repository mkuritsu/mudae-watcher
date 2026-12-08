import { z } from "zod";

export const listingEntry = z.object({
  name: z.string(),
  adult: z.boolean().default(false),
  rank: z.number().nullish(),
  idChar: z.string(),
  idSeries: z.string().nullish(),
});

export type ListingEntry = z.infer<typeof listingEntry>;

export const seriesListingEntry = z.object({
  name: z.string(),
  adult: z.boolean().default(false),
  rank: z.number().nullish(),
  idSeries: z.string(),
});

export type SeriesListingEntry = z.infer<typeof seriesListingEntry>;

export const searchResponse = <T>(entry: z.ZodType<T>) =>
  z.object({
    more: z.boolean(),
    total: z.number(),
    results: z.array(entry).default([]),
  });

const characterImage = z.object({
  number: z.number().nullable(),
  id: z.string().nullable(),
  url: z.string().nullable(),
  animated: z.boolean(),
  // Only set with `--download`; null if the download failed.
  localPath: z.string().nullable().optional(),
});

export type CharacterImage = z.infer<typeof characterImage>;

export const character = z.object({
  id: z.string(),
  name: z.string().nullable(),
  uniqueName: z.string().nullable(),
  gender: z.string().nullable(),
  rank: z.number().nullable(),
  seriesId: z.string().nullable(),
  descriptions: z.array(
    z.object({ index: z.number(), label: z.string().nullable(), text: z.string().nullable() }),
  ),
  aliases: z.array(z.string()),
  images: z.array(characterImage),
  lastUpdated: z.object({
    aliases: z.string().nullable(),
    tags: z.string().nullable(),
    description: z.string().nullable(),
    images: z.string().nullable(),
    series: z.string().nullable(),
    relatedCharacters: z.string().nullable(),
  }),
  scrapedAt: z.string().optional(),
});

export type Character = z.infer<typeof character>;

export const seriesRecord = z.object({
  id: z.string(),
  name: z.string().nullable(),
  rank: z.number().nullable(),
  images: z.object({ cover: z.string().nullable() }),
  types: z.array(z.string()),
  genres: z.array(z.string()),
  descriptions: z.array(z.string()),
  lastUpdated: z.object({
    aliases: z.string().nullable(),
    description: z.string().nullable(),
    relatedSeries: z.string().nullable(),
  }),
  parentBundleIds: z.array(z.string()),
  scrapedAt: z.string().optional(),
});

export type Series = z.infer<typeof seriesRecord>;

export interface SeriesPage {
  type: string | null;
  series: Series;
}

export interface FailedPage {
  id: string;
  name: string;
  url: string;
  attempts: number;
  error: string;
}

export interface Output {
  source: string;
  scrapedAt: string;
  count: number;
  characters?: Array<Character>;
  series?: Array<Series>;
  bundles?: Array<Series>;
  failed?: Array<FailedPage>;
}
