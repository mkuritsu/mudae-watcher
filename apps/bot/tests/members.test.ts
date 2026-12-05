import { describe, expect, it } from "vite-plus/test";

import type { NamedMember } from "../src/members.ts";
import { findMemberByUsername, toGuildUser } from "../src/members.ts";

function member(id: string, username: string): NamedMember {
  return { id, user: { username } };
}

describe("findMemberByUsername", () => {
  const alice = member("1", "alice");
  const bob = member("2", "bob");

  it("finds the member with the username", () => {
    expect(findMemberByUsername([alice, bob], "bob")).toBe(bob);
  });

  it("matches the username exactly", () => {
    expect(findMemberByUsername([alice, bob], "Bob")).toBeNull();
    expect(findMemberByUsername([alice, bob], "al")).toBeNull();
  });

  it("returns null when nobody has the username", () => {
    expect(findMemberByUsername([alice, bob], "carol")).toBeNull();
  });
});

describe("toGuildUser", () => {
  it("uses the member's guild display name and avatar", () => {
    const user = toGuildUser({
      ...member("123456789012345678", "alice"),
      displayName: "Ally",
      displayAvatarURL: ({ extension, size }) =>
        `https://cdn.discordapp.com/avatars/123456789012345678/abc.${extension}?size=${size}`,
    });

    expect(user).toEqual({
      userId: "123456789012345678",
      username: "alice",
      displayName: "Ally",
      avatarUrl: "https://cdn.discordapp.com/avatars/123456789012345678/abc.webp?size=128",
    });
  });
});
