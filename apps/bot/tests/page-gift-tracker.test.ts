import { describe, expect, it } from "vite-plus/test";

import type { PageGift } from "../src/mudae/ownership.ts";
import { OFFER_WINDOW_MS, PageGiftTracker } from "../src/page-gift-tracker.ts";

const gift: PageGift = { kind: "page-gift", pages: [1, 2], recipientId: "1" };
const offer = { pages: [1, 2], recipientId: "1", giverUsername: "giver" };

describe("PageGiftTracker", () => {
  it("tells who offered the pages, once", () => {
    const tracker = new PageGiftTracker();
    tracker.noteOffer("c1", offer, 0);

    expect(tracker.takeGiver("c1", gift, 1000)).toBe("giver");
    expect(tracker.takeGiver("c1", gift, 1000)).toBeNull();
  });

  it.each([
    ["another channel", "c2", gift],
    ["other pages", "c1", { ...gift, pages: [1] }],
    ["another recipient", "c1", { ...gift, recipientId: "2" }],
  ])("ignores an offer for %s", (_, channelId, confirmed) => {
    const tracker = new PageGiftTracker();
    tracker.noteOffer("c1", offer, 0);

    expect(tracker.takeGiver(channelId, confirmed, 1000)).toBeNull();
    expect(tracker.takeGiver("c1", gift, 1000)).toBe("giver");
  });

  it("forgets offers Mudae gave up on", () => {
    const tracker = new PageGiftTracker();
    tracker.noteOffer("c1", offer, 0);

    expect(tracker.takeGiver("c1", gift, OFFER_WINDOW_MS + 1)).toBeNull();
  });

  it("accepts an offer its giver repeated", () => {
    const tracker = new PageGiftTracker();
    tracker.noteOffer("c1", offer, 0);
    tracker.noteOffer("c1", offer, 1000);

    expect(tracker.takeGiver("c1", gift, 2000)).toBe("giver");
  });

  it("does not guess between several givers", () => {
    const tracker = new PageGiftTracker();
    tracker.noteOffer("c1", offer, 0);
    tracker.noteOffer("c1", { ...offer, giverUsername: "other" }, 1000);

    expect(tracker.takeGiver("c1", gift, 2000)).toBeNull();
  });
});
