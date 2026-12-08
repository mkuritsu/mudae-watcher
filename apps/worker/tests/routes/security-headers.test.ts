import { Hono } from "hono";
import { describe, expect, it } from "vite-plus/test";

import { SECURITY_HEADERS, securityHeaders } from "../../src/routes/security-headers.ts";

const app = new Hono()
  .use(securityHeaders)
  .get("/json", (c) => c.json({ ok: true }))
  .get("/raw", () => new Response("raw", { status: 202 }));

describe("securityHeaders", () => {
  it.each(["/json", "/raw", "/missing"])("adds the headers to %s", async (path) => {
    const response = await app.request(path);

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
  });
});
