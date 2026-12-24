import { z } from "zod";

import { GENDERS } from "./gender.ts";

export const CATALOG_SORTS = ["name", "series", "kakera", "owner"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export const CLAIMED_FILTERS = ["yes", "no"] as const;
export type ClaimedFilter = (typeof CLAIMED_FILTERS)[number];

export const MAX_CATALOG_PAGE_SIZE = 100;
export const MAX_CATALOG_SERIES = 50;
export const MAX_CATALOG_SEARCH_LENGTH = 100;

const search = z.string().trim().max(MAX_CATALOG_SEARCH_LENGTH);

export const BrowseCatalogQuery = z.compile(
  z.object({
    search,
    sort: z.enum(CATALOG_SORTS).optional(),
    order: z.enum(["asc", "desc"]),
    series: z.array(z.string()).max(MAX_CATALOG_SERIES),
    hideGender: z.array(z.enum(GENDERS)).max(GENDERS.length),
    claimed: z.enum(CLAIMED_FILTERS).optional(),
    mine: z.literal("hide").optional(),
    page: z.coerce.number().int().min(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_CATALOG_PAGE_SIZE),
  }),
);
export type BrowseCatalogQuery = z.infer<typeof BrowseCatalogQuery>;

export const CatalogCharacter = z.compile(
  z.object({
    id: z.string(),
    name: z.string(),
    uniqueName: z.string(),
    series: z.string(),
    imageUrl: z.url(),
    owner: z.object({ id: z.string(), displayName: z.string(), avatarUrl: z.url() }).nullable(),
    kakera: z.int().min(0).nullable(),
    kakeraUpdatedAt: z.iso.datetime().nullable(),
  }),
);
export type CatalogCharacter = z.infer<typeof CatalogCharacter>;

export const BrowseCatalogResponse = z.compile(
  z.object({
    characters: z.array(CatalogCharacter),
    total: z.int().min(0),
    claimed: z.int().min(0),
    genders: z.array(
      z.object({ gender: z.enum(GENDERS), total: z.int().min(0), claimed: z.int().min(0) }),
    ),
  }),
);
export type BrowseCatalogResponse = z.infer<typeof BrowseCatalogResponse>;

export const CatalogSeries = z.compile(z.object({ series: z.string(), count: z.int().min(1) }));
export type CatalogSeries = z.infer<typeof CatalogSeries>;

export const ListCatalogSeriesQuery = z.compile(z.object({ search }));
export type ListCatalogSeriesQuery = z.infer<typeof ListCatalogSeriesQuery>;

export const ListCatalogSeriesResponse = z.compile(
  z.object({ series: z.array(CatalogSeries), total: z.int().min(0) }),
);
export type ListCatalogSeriesResponse = z.infer<typeof ListCatalogSeriesResponse>;
