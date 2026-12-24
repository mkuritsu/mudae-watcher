import type { ApiError } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";

import { adminService } from "./routes/admin.ts";
import { botService } from "./routes/bot.ts";
import { securityHeaders } from "./routes/security-headers.ts";
import { webService } from "./routes/web.ts";

export { Catalog } from "./catalog/catalog.ts";
export { Registrations } from "./guilds/registrations.ts";
export { Guild } from "./guilds/guild.ts";
export { Sessions } from "./auth/sessions.ts";
export { Syncs } from "./syncs/syncs.ts";
export { Trade } from "./trades/trade.ts";
export { TradingRoom } from "./trades/trading-room.ts";

function notFound(c: Context) {
  return c.json({ error: "Not found" } satisfies ApiError, 404);
}

function onError(error: Error, c: Context) {
  console.error("Unhandled error:", error);
  return c.json({ error: "Internal server error" } satisfies ApiError, 500);
}

const app = new Hono<{ Bindings: Env }>()
  .use(securityHeaders)
  .route("/api/admin", adminService)
  .route("/api/bot", botService)
  .route("/api", webService)
  .notFound(notFound)
  .onError(onError);

export default { fetch: app.fetch } satisfies ExportedHandler<Env>;
