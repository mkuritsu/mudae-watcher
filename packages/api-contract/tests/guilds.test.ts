import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { Guild, ListGuildsResponse } from "../src/guilds.ts";

const guild = {
  id: "123456789012345678",
  name: "Harem Enjoyers",
  iconUrl: "https://cdn.discordapp.com/icons/123456789012345678/abc.webp?size=256",
  registered: true,
};

describe("Guild", () => {
  it("accepts a guild without an icon", () => {
    expect(Guild.parse({ ...guild, iconUrl: null })).toStrictEqual({ ...guild, iconUrl: null });
  });

  it("rejects an invalid ID", () => {
    expect(Guild.safeParse({ ...guild, id: "general" }).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(Object.entries({ Guild, ListGuildsResponse }))(
    "%s uses only compilable features",
    (_, schema) => {
      expect(() => compile(schema, { strict: true })).not.toThrow();
    },
  );
});
