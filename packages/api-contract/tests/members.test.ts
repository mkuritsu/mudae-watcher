import { describe, expect, it } from "vite-plus/test";

import { ListMembersResponse } from "../src/members.ts";

const member = {
  id: "123456789012345678",
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: "https://cdn.discordapp.com/avatars/123456789012345678/abc.webp?size=128",
  characterCount: 12,
};

describe("ListMembersResponse", () => {
  it("accepts the guild's members", () => {
    expect(ListMembersResponse.parse({ members: [member] })).toStrictEqual({ members: [member] });
  });

  it("rejects a fractional character count", () => {
    expect(
      ListMembersResponse.safeParse({ members: [{ ...member, characterCount: 1.5 }] }).success,
    ).toBe(false);
  });
});
