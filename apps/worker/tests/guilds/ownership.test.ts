import { describe, expect, it } from "vite-plus/test";

import type { OwnedCharacterRef } from "../../src/guilds/ownership.ts";
import {
  HAREM_PAGE_SIZE,
  planDivorce,
  planGift,
  planPageGift,
  planTrade,
} from "../../src/guilds/ownership.ts";

type Stored = OwnedCharacterRef & { name: string };

const alice = "100000000000000001";
const bob = "100000000000000002";
const carol = "100000000000000003";

const megumi: Stored = { characterId: "1", name: "Megumi Sakura", ownerId: alice };
const tsubame: Stored = { characterId: "2", name: "Tsubame Koyasu", ownerId: bob };
const layton: Stored = { characterId: "3", name: "Professor Layton", ownerId: alice };
const rinOfAlice: Stored = { characterId: "4", name: "Rin", ownerId: alice };
const rinOfBob: Stored = { characterId: "5", name: "Rin", ownerId: bob };

function findIn(characters: ReadonlyArray<Stored>) {
  return (name: string) => characters.filter((character) => character.name === name);
}

const guild = findIn([megumi, tsubame, layton, rinOfAlice, rinOfBob]);

describe("planDivorce", () => {
  it("removes the divorcing user's character", () => {
    expect(planDivorce(alice, "Megumi Sakura", guild)).toEqual({
      moves: [],
      removals: [megumi],
      unknown: [],
    });
  });

  it("picks the divorcing user's character among namesakes", () => {
    expect(planDivorce(bob, "Rin", guild).removals).toEqual([rinOfBob]);
  });

  it("leaves another user's character alone", () => {
    expect(planDivorce(bob, "Megumi Sakura", guild)).toEqual({
      moves: [],
      removals: [],
      unknown: ["Megumi Sakura"],
    });
  });
});

describe("planGift", () => {
  it("moves each named character to the recipient", () => {
    expect(planGift(carol, ["Megumi Sakura", "Professor Layton"], guild)).toEqual({
      moves: [
        { character: megumi, ownerId: carol },
        { character: layton, ownerId: carol },
      ],
      removals: [],
      unknown: [],
    });
  });

  it("does not count the recipient's own namesake", () => {
    expect(planGift(bob, ["Rin"], guild).moves).toEqual([{ character: rinOfAlice, ownerId: bob }]);
  });

  it("reports names it cannot pin to one character", () => {
    expect(planGift(carol, ["Rin", "Nobody"], guild)).toEqual({
      moves: [],
      removals: [],
      unknown: ["Rin", "Nobody"],
    });
  });
});

describe("planPageGift", () => {
  const harem = Array.from({ length: 2 * HAREM_PAGE_SIZE + 3 }, (_, index) => ({
    characterId: String(index),
    ownerId: alice,
  }));
  const movedIds = (pages: ReadonlyArray<number>) =>
    planPageGift(bob, pages, harem).moves.map(({ character }) => Number(character.characterId));

  it("moves the characters of the page to the recipient", () => {
    const plan = planPageGift(bob, [2], harem);

    expect(plan.moves).toEqual(
      harem.slice(15, 30).map((character) => ({ character, ownerId: bob })),
    );
    expect(plan.removals).toEqual([]);
    expect(plan.unknown).toEqual([]);
  });

  it("moves what a shorter last page holds", () => {
    expect(movedIds([3])).toEqual([30, 31, 32]);
  });

  it("counts every page from the harem before the gift", () => {
    expect(movedIds([1, 3])).toEqual([...Array.from({ length: 15 }, (_, i) => i), 30, 31, 32]);
  });

  it("moves a repeated page once", () => {
    expect(movedIds([3, 3])).toEqual([30, 31, 32]);
  });

  it("reports pages past the end of the harem", () => {
    expect(planPageGift(bob, [4], harem)).toEqual({ moves: [], removals: [], unknown: ["page 4"] });
  });
});

describe("planTrade", () => {
  it("swaps the characters of both sides", () => {
    expect(planTrade([["Megumi Sakura", "Professor Layton"], ["Tsubame Koyasu"]], guild)).toEqual({
      moves: [
        { character: megumi, ownerId: bob },
        { character: layton, ownerId: bob },
        { character: tsubame, ownerId: alice },
      ],
      removals: [],
      unknown: [],
    });
  });

  it("takes a side's characters from their owner when the other side's owner is unknown", () => {
    expect(planTrade([["Megumi Sakura"], ["Somebody Unseen"]], guild)).toEqual({
      moves: [],
      removals: [megumi],
      unknown: ["Somebody Unseen"],
    });
  });

  it("takes the characters traded for nothing from their owner", () => {
    expect(planTrade([[], ["Tsubame Koyasu"]], guild).removals).toEqual([tsubame]);
  });

  it("does not trust a side owned by several users", () => {
    const sides = [["Megumi Sakura"], ["Tsubame Koyasu", "Professor Layton"]] as const;

    expect(planTrade(sides, guild)).toEqual({
      moves: [{ character: tsubame, ownerId: alice }],
      removals: [megumi],
      unknown: [],
    });
  });
});
