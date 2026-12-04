import { describe, expect, it } from "vite-plus/test";

import worker from "../src/index.ts";

describe("worker fetch handler", () => {
  it("responds with a hello world message", async () => {
    const response = worker.fetch();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toContain("Hello, world!");
  });
});
