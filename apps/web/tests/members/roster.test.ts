import { describe, expect, it } from "vite-plus/test";

import { matchesName, withPerson } from "../../src/members/roster.ts";

const zoe = { id: "3", displayName: "Zoë", username: "zoe.k" };
const amy = { id: "1", displayName: "amy", username: "amy" };
const bob = { id: "2", displayName: "Bob", username: "builder" };

describe("matchesName", () => {
  it("finds the display name or the username, ignoring case and accents", () => {
    expect(matchesName(zoe, "ZOE")).toBe(true);
    expect(matchesName(bob, "build")).toBe(true);
    expect(matchesName(bob, "amy")).toBe(false);
  });

  it("matches everyone while the text is blank", () => {
    expect(matchesName(bob, "  ")).toBe(true);
  });
});

describe("withPerson", () => {
  it("adds the person in display name order", () => {
    expect(withPerson([amy, zoe], bob)).toEqual([amy, bob, zoe]);
  });

  it("replaces someone already there", () => {
    const renamed = { ...zoe, displayName: "Aaron" };

    expect(withPerson([amy, bob, zoe], renamed)).toEqual([renamed, amy, bob]);
  });
});
