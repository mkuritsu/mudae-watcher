import type { Trade } from "@mudae-watcher/api-contract";

import { viewSides } from "../trading/offers.ts";
import { TradeOffer } from "./trade-offer.tsx";

type TradeOffersProps = {
  trade: Pick<Trade, "proposer" | "partner">;
  viewerId: string;
};

export function TradeOffers({ trade, viewerId }: TradeOffersProps) {
  const { first, second, involved } = viewSides(trade, viewerId);
  return (
    <div className="trade-offers">
      <TradeOffer
        title={involved ? "You give" : `${first.person.displayName} gives`}
        person={first.person}
        characters={first.characters}
      />
      <TradeOffer
        title={involved ? "You get" : `${second.person.displayName} gives`}
        person={second.person}
        characters={second.characters}
      />
    </div>
  );
}
