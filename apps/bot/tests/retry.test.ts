import { describe, expect, it } from "vite-plus/test";

import { backoffDelay, withRetry } from "../src/retry.ts";

const policy = { attempts: 3, minDelayMs: 100, maxDelayMs: 250 };

function failingTimes(failures: number) {
  let calls = 0;
  const task = async () => {
    calls += 1;
    await Promise.resolve();
    if (calls <= failures) {
      throw new Error(`failure ${calls}`);
    }
    return "done";
  };
  return { task, calls: () => calls };
}

function recordSleeps() {
  const sleeps: Array<number> = [];
  const sleep = async (ms: number) => {
    sleeps.push(ms);
    await Promise.resolve();
  };
  return { sleeps, sleep };
}

describe("backoffDelay", () => {
  it("doubles up to the maximum", () => {
    expect([0, 1, 2].map((failures) => backoffDelay(failures, policy))).toEqual([100, 200, 250]);
  });
});

describe("withRetry", () => {
  it("retries until the task succeeds, waiting longer each time", async () => {
    const { task, calls } = failingTimes(2);
    const { sleeps, sleep } = recordSleeps();

    await expect(withRetry(task, { ...policy, sleep })).resolves.toBe("done");
    expect(calls()).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("throws the last error once every attempt failed", async () => {
    const { task, calls } = failingTimes(5);
    const { sleep } = recordSleeps();

    await expect(withRetry(task, { ...policy, sleep })).rejects.toThrow("failure 3");
    expect(calls()).toBe(3);
  });

  it("does not retry an error it should not", async () => {
    const { task, calls } = failingTimes(5);
    const { sleeps, sleep } = recordSleeps();

    await expect(withRetry(task, { ...policy, sleep, shouldRetry: () => false })).rejects.toThrow(
      "failure 1",
    );
    expect(calls()).toBe(1);
    expect(sleeps).toEqual([]);
  });
});
