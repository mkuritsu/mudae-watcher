import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { GetMeResponse, LoginError, User } from "../src/auth.ts";

const user = {
  id: "123456789012345678",
  username: "kakera_hunter",
  displayName: "Kakera Hunter",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

describe("User", () => {
  it("accepts a user", () => {
    expect(User.parse(user)).toStrictEqual(user);
  });

  it("requires an avatar URL", () => {
    expect(User.safeParse({ ...user, avatarUrl: "0.png" }).success).toBe(false);
  });
});

describe("LoginError", () => {
  it("only accepts known reasons", () => {
    expect(LoginError.safeParse("cancelled").success).toBe(true);
    expect(LoginError.safeParse("nope").success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(Object.entries({ User, GetMeResponse, LoginError }))(
    "%s uses only compilable features",
    (_, schema) => {
      expect(() => compile(schema, { strict: true })).not.toThrow();
    },
  );
});
