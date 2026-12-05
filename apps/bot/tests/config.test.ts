import { describe, expect, it } from "vite-plus/test";

import { ConfigError, loadConfig } from "../src/config.ts";

const valid = {
  DISCORD_TOKEN: "discord-token",
  MUDAE_BOT_ID: "432610292342587392",
  SERVICE_URL: "https://mudae-watcher-dev.example.workers.dev",
  SERVICE_API_TOKEN: "service-token",
};

describe("loadConfig", () => {
  it("maps the environment to a config", () => {
    expect(loadConfig({ ...valid, UNRELATED: "ignored" })).toEqual({
      discordToken: "discord-token",
      mudaeBotId: "432610292342587392",
      developmentMode: false,
      apiService: {
        url: "https://mudae-watcher-dev.example.workers.dev",
        apiToken: "service-token",
      },
    });
  });

  it("enables development mode with DEVELOPMENT_MODE", () => {
    expect(loadConfig({ ...valid, DEVELOPMENT_MODE: "true" }).developmentMode).toBe(true);
    expect(loadConfig({ ...valid, DEVELOPMENT_MODE: "false" }).developmentMode).toBe(false);
  });

  it("rejects a DEVELOPMENT_MODE that is not a boolean", () => {
    expect(() => loadConfig({ ...valid, DEVELOPMENT_MODE: "maybe" })).toThrow(
      "DEVELOPMENT_MODE: must be true or false",
    );
  });

  it("lists every problem in one error", () => {
    expect(() =>
      loadConfig({ MUDAE_BOT_ID: "432610292342587392", SERVICE_URL: "ftp://service" }),
    ).toThrow(
      [
        "Invalid bot configuration:",
        "  - DISCORD_TOKEN: is not set",
        "  - SERVICE_URL: must be an http:// or https:// URL",
        "  - SERVICE_API_TOKEN: is not set",
      ].join("\n"),
    );
  });

  it("throws a ConfigError", () => {
    let thrown: unknown;
    try {
      loadConfig({});
    } catch (error: unknown) {
      thrown = error;
    }

    expect(ConfigError.is(thrown)).toBe(true);
    expect(ConfigError.is(new Error("other"))).toBe(false);
  });

  it("rejects an API service URL that is not a URL", () => {
    expect(() => loadConfig({ ...valid, SERVICE_URL: "localhost:8787" })).toThrow(
      "SERVICE_URL: must be an http:// or https:// URL",
    );
  });
});
