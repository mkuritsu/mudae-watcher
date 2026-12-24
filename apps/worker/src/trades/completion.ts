import type { OwnedCharacterRef, OwnershipPlan } from "../guilds/ownership.ts";
import type { TradeEntry } from "./trade-index.ts";

type Offer = Pick<
  TradeEntry,
  "tradeId" | "proposerId" | "partnerId" | "proposerCharacters" | "partnerCharacters"
>;

function isExactly(given: ReadonlySet<string> | undefined, offered: ReadonlyArray<string>) {
  return given?.size === offered.length && offered.every((id) => given.has(id));
}

export function tradesMadeBy(
  plan: OwnershipPlan<OwnedCharacterRef>,
  trades: ReadonlyArray<Offer>,
): Array<string> {
  if (plan.unknown.length > 0 || plan.removals.length > 0) {
    return [];
  }
  const givenBy = new Map<string, Set<string>>();
  for (const { character } of plan.moves) {
    const given = givenBy.get(character.ownerId) ?? new Set();
    givenBy.set(character.ownerId, given.add(character.characterId));
  }
  return trades.flatMap((trade) =>
    isExactly(givenBy.get(trade.proposerId), trade.proposerCharacters) &&
    isExactly(givenBy.get(trade.partnerId), trade.partnerCharacters)
      ? [trade.tradeId]
      : [],
  );
}
