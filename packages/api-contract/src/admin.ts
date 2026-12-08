import { z } from "zod";

// One line of the NDJSON that `POST /api/admin/catalog/characters` takes.
export const ImportedCharacter = z.object({
  characterId: z.string(),
  name: z.string().min(1),
  uniqueName: z.string().min(1),
  series: z.string().min(1),
  imageUrl: z.url(),
});
export type ImportedCharacter = z.infer<typeof ImportedCharacter>;

// `total`: how many characters the catalog has after the import.
export const ImportCatalogResponse = z.object({
  imported: z.int().min(0),
  total: z.int().min(0),
});
export type ImportCatalogResponse = z.infer<typeof ImportCatalogResponse>;
