import type { ApiError } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";

import { adminService } from "./admin-service.ts";
import { botService } from "./bot-service.ts";
import { webService } from "./web-service.ts";

export { Catalog } from "./catalog.ts";
export { Registrations } from "./registrations.ts";
export { Guild } from "./guild.ts";
export { Sessions } from "./sessions.ts";
export { Syncs } from "./syncs.ts";

function notFound(c: Context) {
  return c.json({ error: "Not found" } satisfies ApiError, 404);
}

function onError(error: Error, c: Context) {
  console.error("Unhandled error:", error);
  return c.json({ error: "Internal server error" } satisfies ApiError, 500);
}

const app = new Hono<{ Bindings: Env }>()
  .route("/api/admin", adminService)
  .route("/api", webService)
  .route("/bot", botService)
  .notFound(notFound)
  .onError(onError);

export default { fetch: app.fetch } satisfies ExportedHandler<Env>;
