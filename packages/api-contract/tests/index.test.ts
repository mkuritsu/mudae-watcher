import { describe, expect, it } from "vite-plus/test";

import { GetMeResponse as AuthGetMeResponse } from "../src/auth.ts";
import { ListGuildsResponse as GuildsListGuildsResponse } from "../src/guilds.ts";
import { GetMeResponse, ListGuildsResponse } from "../src/index.ts";

describe("index", () => {
  it("re-exports the auth and guild schemas", () => {
    expect(GetMeResponse).toBe(AuthGetMeResponse);
    expect(ListGuildsResponse).toBe(GuildsListGuildsResponse);
  });
});
