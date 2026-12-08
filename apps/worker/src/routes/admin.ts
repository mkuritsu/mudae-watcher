import type { ApiError, ImportCatalogResponse } from "@mudae-watcher/api-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";

import { catalog } from "../catalog/catalog.ts";
import { importCharacters } from "../catalog/import.ts";
import type { WebEnv } from "./web-login.ts";
import { noStore, requireLogin } from "./web-login.ts";

const ADMIN_USER_ID = "343915488562380803";

// Answers like an unknown route, so the admin API stays hidden from everyone else.
const requireAdmin = createMiddleware<WebEnv>(async (c, next) => {
  if (c.var.session.userId !== ADMIN_USER_ID) {
    return c.json({ error: "Not found" } satisfies ApiError, 404);
  }
  return next();
});

function withSavedCount({ error, imported }: { error: string; imported: number }): string {
  return `${error} (${imported} characters were saved before it)`;
}

async function importCatalog(c: Context<WebEnv>) {
  const contentType = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/x-ndjson") {
    return c.json({ error: "Send the characters as application/x-ndjson" } satisfies ApiError, 415);
  }
  const body = c.req.raw.body;
  if (body === null) {
    return c.json({ error: "The request has no body" } satisfies ApiError, 400);
  }
  const stub = catalog(c.env);
  const result = await importCharacters(
    body.pipeThrough(new TextDecoderStream()),
    async (batch) => {
      await stub.upsertCharacters(
        batch.map(({ id, ...character }) => ({ characterId: id, ...character })),
      );
    },
  );
  switch (result.status) {
    case "imported":
      return c.json({
        imported: result.imported,
        total: await stub.countCharacters(),
      } satisfies ImportCatalogResponse);
    case "invalid-line":
      return c.json({ error: withSavedCount(result) } satisfies ApiError, 400);
    case "save-failed":
      console.error("Catalog import failed:", result.error);
      return c.json({ error: withSavedCount(result) } satisfies ApiError, 500);
  }
}

export const adminService = new Hono<WebEnv>()
  .use(noStore)
  .use(csrf())
  .use(requireLogin)
  .use(requireAdmin)
  .post("/catalog/characters", importCatalog);
