import { describe, expect, it } from "vite-plus/test";

import { orderClaimDates } from "../../src/guilds/claim-order.ts";

const now = 1_000_000;

function isIncreasing(dates: ReadonlyArray<number>) {
  return dates.every((date, index) => index === 0 || (dates[index - 1] ?? date) < date);
}

describe("orderClaimDates", () => {
  it("keeps known dates already in order", () => {
    expect(orderClaimDates([100, 200, 300], now)).toEqual([100, 200, 300]);
  });

  it("dates a collection with no known claim just before now, in order", () => {
    expect(orderClaimDates([null, null, null], now)).toEqual([now - 2, now - 1, now]);
  });

  it("places new characters at the end after the last known claim, up to now", () => {
    expect(orderClaimDates([100, 200, null, null], now)).toEqual([100, 200, now - 1, now]);
  });

  it("places new characters at the start just before the first known claim", () => {
    expect(orderClaimDates([null, null, 500], now)).toEqual([498, 499, 500]);
  });

  it("spreads new characters evenly between two known claims", () => {
    expect(orderClaimDates([100, null, null, null, 500], now)).toEqual([100, 200, 300, 400, 500]);
  });

  it("changes only the known dates out of order", () => {
    expect(orderClaimDates([100, 900, 200, 300], now)).toEqual([100, 150, 200, 300]);
    expect(orderClaimDates([100, 50, 200], now)).toEqual([49, 50, 200]);
  });

  it("changes the fewest known dates", () => {
    const known = [100, 200, 300, 50, 400, 500];
    const dates = orderClaimDates(known, now);
    expect(isIncreasing(dates)).toBe(true);
    expect(dates.filter((date, index) => date !== known[index])).toHaveLength(1);
  });

  it("separates equal known dates, keeping the last one", () => {
    expect(orderClaimDates([700, 700, 700], now)).toEqual([698, 699, 700]);
  });

  it("orders new and moved characters together", () => {
    const dates = orderClaimDates([null, 300, 100, null, 200, null, 400, null], now);
    expect(isIncreasing(dates)).toBe(true);
    expect([dates[2], dates[4], dates[6]]).toEqual([100, 200, 400]);
    expect(dates.at(-1)).toBe(now);
  });

  it("stays after the last known claim when it is not before now", () => {
    expect(orderClaimDates([now + 10, null], now)).toEqual([now + 10, now + 11]);
  });

  it("keeps the order between close known claims, if not always apart", () => {
    const dates = orderClaimDates([100, null, null, null, 102], now);
    expect(dates).toEqual([100, 100, 101, 101, 102]);
  });
});
