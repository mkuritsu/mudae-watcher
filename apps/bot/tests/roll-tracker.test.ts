import type { APIEmbed } from "discord.js";
import { describe, expect, it } from "vite-plus/test";

import { MAX_OPEN_ROLLS, RollTracker } from "../src/roll-tracker.ts";

const kakeraEmoji = "<:kakera:469835869059153940>";

const unclaimedRoll: APIEmbed = {
  author: { name: "Kokoro (OP)" },
  description: `One Piece\n**41**${kakeraEmoji}\nReact with any emoji to claim!`,
  image: { url: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png" },
};

const claimedRoll: APIEmbed = {
  ...unclaimedRoll,
  description: `One Piece\n**41**${kakeraEmoji}`,
  footer: { text: "Belongs to mkuritsu" },
};

describe("RollTracker", () => {
  it("reports an unclaimed roll edited to belong to someone", () => {
    const tracker = new RollTracker();
    tracker.noteRoll("m1", [unclaimedRoll]);
    expect(tracker.claim("m1", [claimedRoll])?.claimedBy).toBe("mkuritsu");
  });

  it("ignores edits of a roll that was already claimed when rolled", () => {
    const tracker = new RollTracker();
    tracker.noteRoll("m1", [claimedRoll]);
    expect(tracker.claim("m1", [claimedRoll])).toBeNull();
  });

  it("ignores edits of rolls it never saw", () => {
    expect(new RollTracker().claim("m1", [claimedRoll])).toBeNull();
  });

  it("returns the roll, claimed or not", () => {
    const tracker = new RollTracker();
    expect(tracker.noteRoll("m1", [unclaimedRoll])?.characterId).toBe("7097270");
    expect(tracker.noteRoll("m2", [claimedRoll])?.kakeraValue).toBe(41);
    expect(tracker.noteRoll("m3", [{ description: "$tu output" }])).toBeNull();
  });

  it("waits for the edit that claims the roll, and reports it once", () => {
    const tracker = new RollTracker();
    tracker.noteRoll("m1", [unclaimedRoll]);
    expect(tracker.claim("m1", [unclaimedRoll])).toBeNull();
    expect(tracker.claim("m1", [claimedRoll])).not.toBeNull();
    expect(tracker.claim("m1", [claimedRoll])).toBeNull();
  });

  it("ignores messages that are not rolls", () => {
    const tracker = new RollTracker();
    tracker.noteRoll("m1", [{ description: "$tu output" }]);
    expect(tracker.claim("m1", [claimedRoll])).toBeNull();
  });

  it("forgets the oldest rolls past its limit", () => {
    const tracker = new RollTracker();
    for (let index = 0; index <= MAX_OPEN_ROLLS; index++) {
      tracker.noteRoll(`m${index}`, [unclaimedRoll]);
    }
    expect(tracker.claim("m0", [claimedRoll])).toBeNull();
    expect(tracker.claim(`m${MAX_OPEN_ROLLS}`, [claimedRoll])).not.toBeNull();
  });
});
