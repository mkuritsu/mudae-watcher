import type { ApiError } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";

import { botService } from "./bot-service.ts";

export { Registrations } from "./registrations.ts";

function health(c: Context) {
  return c.text("mudae-watcher worker is running.");
}

function notFound(c: Context) {
  return c.json({ error: "Not found" } satisfies ApiError, 404);
}

function onError(error: Error, c: Context) {
  console.error("Unhandled error:", error);
  return c.json({ error: "Internal server error" } satisfies ApiError, 500);
}

const app = new Hono<{ Bindings: Env }>()
  .get("/", health)
  .route("/bot", botService)
  .notFound(notFound)
  .onError(onError);

export default app;
