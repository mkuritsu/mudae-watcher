type Dated = { index: number; date: number };

// The indices of the longest run of dates that already increase, preferring later entries on ties.
function increasingRun(dates: ReadonlyArray<number | null>): Set<number> {
  const tails: Array<Dated> = [];
  const previous = new Map<number, Dated | undefined>();
  dates.forEach((date, index) => {
    if (date === null) {
      return;
    }
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((tails[middle]?.date ?? date) < date) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous.set(index, tails[low - 1]);
    tails[low] = { index, date };
  });
  const run = new Set<number>();
  for (let entry = tails.at(-1); entry; entry = previous.get(entry.index)) {
    run.add(entry.index);
  }
  return run;
}

// Dates for `count` claims between two kept ones: packed against `before`, or `now` when it is
// the last, and spread evenly when both sides are known.
function fill(
  count: number,
  after: number | undefined,
  before: number | undefined,
  now: number,
): Array<number> {
  const at = (date: (index: number) => number) => Array.from({ length: count }, (_, i) => date(i));
  if (before === undefined) {
    const first = Math.max(now - count + 1, after === undefined ? -Infinity : after + 1);
    return at((i) => first + i);
  }
  if (after === undefined) {
    return at((i) => before - count + i);
  }
  return at((i) => after + Math.floor(((before - after) * (i + 1)) / (count + 1)));
}

// Claim dates for a `$mmkm`'s characters in its order, which is the claim order, oldest first:
// `known` holds each one's stored date, or null for a character new to the collection. The fewest
// known dates change, only those out of order, and the rest are placed between their neighbours.
export function orderClaimDates(known: ReadonlyArray<number | null>, now: number): Array<number> {
  const kept = increasingRun(known);
  const dates: Array<number> = [];
  let gap = 0;
  let after: number | undefined;
  const close = (before: number | undefined) => {
    dates.push(...fill(gap, after, before, now));
    gap = 0;
  };
  known.forEach((date, index) => {
    if (date !== null && kept.has(index)) {
      close(date);
      dates.push(date);
      after = date;
    } else {
      gap += 1;
    }
  });
  close(undefined);
  return dates;
}
