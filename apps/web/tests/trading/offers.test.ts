import { MAX_TRADE_CHARACTERS } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { OfferedCharacter } from "../../src/trading/offers.ts";
import {
  emptySlots,
  isFull,
  stillOwned,
  timeUntil,
  toggleOffered,
  tradeTitle,
  viewSides,
} from "../../src/trading/offers.ts";

function character(id: string, kakera: number | null = null): OfferedCharacter {
  return { id, name: id, uniqueName: id, series: "Re:Zero", imageUrl: null, kakera };
}

function side(id: string, displayName: string) {
  const person = {
    id,
    username: displayName.toLowerCase(),
    displayName,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  };
  return { person, characters: [] };
}

const full = Array.from({ length: MAX_TRADE_CHARACTERS }, (_, index) => character(String(index)));

describe("toggleOffered", () => {
  it("adds a character at the end and takes it back", () => {
    const offer = toggleOffered([character("a")], character("b"));

    expect(offer.map(({ id }) => id)).toStrictEqual(["a", "b"]);
    expect(toggleOffered(offer, character("a")).map(({ id }) => id)).toStrictEqual(["b"]);
  });

  it("adds nothing to a full offer, but still takes back", () => {
    expect(isFull(full)).toBe(true);
    expect(toggleOffered(full, character("extra"))).toStrictEqual(full);
    expect(toggleOffered(full, character("0"))).toHaveLength(MAX_TRADE_CHARACTERS - 1);
  });
});

describe("stillOwned", () => {
  it("drops what left the collection and takes the latest details", () => {
    const offer = [character("a"), character("b", 10)];

    expect(stillOwned(offer, [character("b", 25), character("c")])).toStrictEqual([
      character("b", 25),
    ]);
  });
});

describe("emptySlots", () => {
  it.each([
    [0, 4],
    [1, 3],
    [4, 0],
    [5, 3],
  ])("completes the last row after %i characters with %i", (count, empty) => {
    expect(emptySlots(count)).toBe(empty);
  });

  it.each([
    [0, 4],
    [3, 1],
    [4, 4],
  ])("leaves room for one more after %i characters with %i", (count, empty) => {
    expect(emptySlots(count, 1)).toBe(empty);
  });
});

describe("viewSides", () => {
  const trade = { proposer: side("1", "Nelly"), partner: side("2", "Rem") };

  it("puts the viewer first, whichever side they are on", () => {
    expect(viewSides(trade, "1")).toMatchObject({ first: trade.proposer, involved: true });
    expect(viewSides(trade, "2")).toMatchObject({ first: trade.partner, involved: true });
  });

  it("starts with the proposer for anyone else", () => {
    expect(viewSides(trade, "3")).toMatchObject({ first: trade.proposer, involved: false });
  });

  it("names the trade after whoever the viewer trades with", () => {
    expect(tradeTitle(trade, "2")).toBe("Trade with Nelly");
    expect(tradeTitle(trade, "3")).toBe("Nelly and Rem’s trade");
  });
});

describe("timeUntil", () => {
  const now = Date.parse("2026-12-24T12:00:00.000Z");

  it.each([
    ["2027-01-23T12:00:00.000Z", "in 30 days"],
    ["2026-12-24T15:00:00.000Z", "in 1 day"],
    ["2026-12-24T11:00:00.000Z", "in 1 day"],
  ])("counts the days until %s", (expiresAt, text) => {
    expect(timeUntil(expiresAt, now)).toBe(text);
  });
});
