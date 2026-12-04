import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { GetMeResponse as AuthGetMeResponse } from "../src/auth.ts";
import { ListGuildsResponse as GuildsListGuildsResponse } from "../src/guilds.ts";
import { ApiError, GetMeResponse, ListGuildsResponse } from "../src/index.ts";

describe("index", () => {
  it("re-exports the auth and guild schemas", () => {
    expect(GetMeResponse).toBe(AuthGetMeResponse);
    expect(ListGuildsResponse).toBe(GuildsListGuildsResponse);
  });

  it("ApiError uses only compilable features", () => {
    expect(() => compile(ApiError, { strict: true })).not.toThrow();
  });
});
