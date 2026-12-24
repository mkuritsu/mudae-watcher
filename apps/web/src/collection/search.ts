import { z } from "zod";

// Whose collection is shown: `member`, the viewer's own without it. Its search, sort and filters
// stay out of the URL; the sort and filters are saved for each collection (`saved-view.ts`).
export const CollectionSearch = z.object({
  member: z.string().regex(/^\d+$/).optional().catch(undefined),
});
