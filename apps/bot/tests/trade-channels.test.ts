import { describe, expect, it } from "vite-plus/test";

import { withThreads } from "../src/trade-channels.ts";

const general = { id: "1", name: "general" };
const trades = { id: "2", name: "trades" };
const staff = { id: "3", name: "staff" };

describe("withThreads", () => {
  it("lists each thread after its channel, and says which one that is", () => {
    const threads = [
      { id: "21", name: "Big trades", parent: trades },
      { id: "11", name: "Memes", parent: general },
      { id: "22", name: "Small trades", parent: trades },
    ];

    expect(withThreads([general, trades], threads)).toEqual([
      general,
      { id: "11", name: "Memes", parentName: "general" },
      trades,
      { id: "21", name: "Big trades", parentName: "trades" },
      { id: "22", name: "Small trades", parentName: "trades" },
    ]);
  });

  it("ends with the threads of channels that are not listed", () => {
    const threads = [
      { id: "31", name: "Deals", parent: staff },
      { id: "91", name: "Orphan", parent: null },
    ];

    expect(withThreads([general], threads)).toEqual([
      general,
      { id: "31", name: "Deals", parentName: "staff" },
    ]);
  });
});
