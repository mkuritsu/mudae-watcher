import { describe, expect, it } from "vite-plus/test";

import {
  AddMemberRequest,
  ListAddableMembersResponse,
  ListMembersResponse,
} from "../src/members.ts";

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

describe("ListAddableMembersResponse", () => {
  it("accepts the server's members without a character count", () => {
    const { characterCount: _, ...serverMember } = member;

    expect(ListAddableMembersResponse.parse({ members: [serverMember] })).toStrictEqual({
      members: [serverMember],
    });
  });
});

describe("AddMemberRequest", () => {
  it("accepts a Discord user ID", () => {
    expect(AddMemberRequest.safeParse({ userId: member.id }).success).toBe(true);
  });

  it("rejects anything but digits", () => {
    expect(AddMemberRequest.safeParse({ userId: "nelly" }).success).toBe(false);
  });
});
