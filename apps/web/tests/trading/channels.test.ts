import { expect, it } from "vite-plus/test";

import { channelTree } from "../../src/trading/channels.ts";

const general = { id: "1", name: "general" };
const trades = { id: "2", name: "trades" };
const big = { id: "21", name: "Big", parentName: "trades" };
const small = { id: "22", name: "Small", parentName: "trades" };
const deals = { id: "31", name: "Deals", parentName: "staff" };

it("puts each thread under its channel, even one that cannot be chosen", () => {
  expect(channelTree([general, trades, big, small, deals])).toStrictEqual([
    { name: "general", channel: general, threads: [] },
    { name: "trades", channel: trades, threads: [big, small] },
    { name: "staff", channel: null, threads: [deals] },
  ]);
});
