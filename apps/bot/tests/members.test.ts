import { describe, expect, it } from "vite-plus/test";

import type { ListedMember, NamedMember } from "../src/members.ts";
import { MEMBERS_PAGE, findMemberByUsername, listGuildUsers, toGuildUser } from "../src/members.ts";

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

function listed(id: string, bot = false): ListedMember {
  return {
    id,
    user: { username: `user${id}`, bot },
    displayName: `User ${id}`,
    displayAvatarURL: () => `https://cdn.discordapp.com/embed/avatars/0.png`,
  };
}

describe("listGuildUsers", () => {
  it("lists everyone but bots", async () => {
    const users = await listGuildUsers(() => Promise.resolve([listed("1"), listed("2", true)]));

    expect(users.map(({ userId }) => userId)).toEqual(["1"]);
  });

  it("turns the pages of a large guild", async () => {
    const afters: Array<string | undefined> = [];
    const firstPage = Array.from({ length: MEMBERS_PAGE }, (_, index) => listed(String(index + 1)));

    const users = await listGuildUsers((after) => {
      afters.push(after);
      return Promise.resolve(after === undefined ? firstPage : [listed("5000")]);
    });

    expect(afters).toEqual([undefined, String(MEMBERS_PAGE)]);
    expect(users).toHaveLength(MEMBERS_PAGE + 1);
  });
});
