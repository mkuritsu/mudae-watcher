import type { PageGift, PageGiftOffer } from "./mudae/ownership.ts";

// Mudae gives up on an offer nobody confirmed after 200 seconds.
export const OFFER_WINDOW_MS = 210_000;

type PendingOffer = { key: string; giverUsername: string; at: number };

function offerKey(channelId: string, { recipientId, pages }: PageGift | PageGiftOffer) {
  return `${channelId}:${recipientId}:${pages.join(",")}`;
}

// Remembers who offered each page gift, which Mudae leaves out once the recipient confirms it.
export class PageGiftTracker {
  #offers: Array<PendingOffer> = [];

  noteOffer(channelId: string, offer: PageGiftOffer, at: number): void {
    const { giverUsername } = offer;
    this.#offers = this.#recent(at);
    this.#offers.push({ key: offerKey(channelId, offer), giverUsername, at });
  }

  // Null when the offer was never seen, or when several members made the same one.
  takeGiver(channelId: string, gift: PageGift, at: number): string | null {
    const key = offerKey(channelId, gift);
    const recent = this.#recent(at);
    this.#offers = recent.filter((offer) => offer.key !== key);
    const givers = new Set(
      recent.filter((offer) => offer.key === key).map(({ giverUsername }) => giverUsername),
    );
    const [giver] = givers;
    return giver !== undefined && givers.size === 1 ? giver : null;
  }

  #recent(now: number): Array<PendingOffer> {
    return this.#offers.filter(({ at }) => now - at <= OFFER_WINDOW_MS);
  }
}
