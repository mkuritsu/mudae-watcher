import { describe, expect, it } from "vite-plus/test";

import type { OwnedCharacterRef, OwnershipPlan } from "../../src/guilds/ownership.ts";
import { tradesMadeBy } from "../../src/trades/completion.ts";

const offer = {
  tradeId: "trade-1",
  proposerId: "alice",
  partnerId: "bob",
  proposerCharacters: ["1", "2"],
  partnerCharacters: ["3"],
};

function moves(...given: Array<[characterId: string, from: string, to: string]>) {
  return {
    moves: given.map(([characterId, from, ownerId]) => ({
      character: { characterId, ownerId: from },
      ownerId,
    })),
    removals: [],
    unknown: [],
  } satisfies OwnershipPlan<OwnedCharacterRef>;
}

const exact = moves(["2", "alice", "bob"], ["1", "alice", "bob"], ["3", "bob", "alice"]);

describe("tradesMadeBy", () => {
  it("finds the trade whose characters changed hands, in any order", () => {
    expect(tradesMadeBy(exact, [offer, { ...offer, tradeId: "trade-2" }])).toEqual([
      "trade-1",
      "trade-2",
    ]);
  });

  it("finds it when the partner started it on Discord", () => {
    expect(tradesMadeBy({ ...exact, moves: exact.moves.toReversed() }, [offer])).toEqual([
      "trade-1",
    ]);
  });

  it.each([
    ["a character is missing", moves(["1", "alice", "bob"], ["3", "bob", "alice"])],
    [
      "one more was given",
      moves(
        ["1", "alice", "bob"],
        ["2", "alice", "bob"],
        ["9", "alice", "bob"],
        ["3", "bob", "alice"],
      ),
    ],
    [
      "someone else gave a character",
      moves(["1", "alice", "bob"], ["2", "alice", "bob"], ["3", "carol", "alice"]),
    ],
    ["a name was not recognised", { ...exact, unknown: ["Someone"] }],
  ])("leaves the trade open when %s", (_, plan) => {
    expect(tradesMadeBy(plan, [offer])).toEqual([]);
  });
});
