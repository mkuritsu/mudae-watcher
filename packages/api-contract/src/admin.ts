import { z } from "zod";

import { GENDERS } from "./gender.ts";

// One line of the NDJSON that `POST /api/admin/catalog/characters` takes.
export const ImportedCharacter = z.compile(
  z.object({
    id: z.string(),
    name: z.string().min(1),
    uniqueName: z.string().min(1),
    series: z.string().min(1),
    gender: z.enum(GENDERS),
    imageUrl: z.url(),
  }),
);
export type ImportedCharacter = z.infer<typeof ImportedCharacter>;

// `total`: how many characters the catalog has after the import.
export const ImportCatalogResponse = z.compile(
  z.object({
    imported: z.int().min(0),
    total: z.int().min(0),
  }),
);
export type ImportCatalogResponse = z.infer<typeof ImportCatalogResponse>;
