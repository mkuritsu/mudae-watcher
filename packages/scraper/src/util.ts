import fs from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { styleText } from "node:util";

export const baseDirectory = process.env["PWD"] ?? process.cwd();

const userArgs = process.argv.slice(2);

export const cliArgs = userArgs[0] === "--" ? userArgs.slice(1) : userArgs;

export const sleep = (ms: number): Promise<void> => setTimeout(Math.max(0, ms));

export const log = (...message: Array<unknown>): void => {
  console.error(`[${new Date().toISOString().slice(11, 19)}]`, ...message);
};

export const warn = (message: string): void => {
  log(styleText("yellow", `Warning: ${message}`, { stream: process.stderr }));
};

export const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  );

export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

export const formatDuration = (ms: number): string => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, "0")}m` : m ? `${m}m${s % 60}s` : `${s}s`;
};

// mudae.net allows ~32 requests per 10s per IP, across all paths.
export class RateLimiter {
  private readonly minGap: number;
  private readonly maxGap: number;
  private gap: number;
  private nextStart = 0;
  private pausedUntil = 0;
  private okStreak = 0;
  private strikes = 0;
  pauses = 0;

  constructor(minGap: number, maxGap = Math.max(minGap * 2, 500)) {
    this.minGap = minGap;
    this.maxGap = maxGap;
    this.gap = minGap;
  }

  get currentGap(): number {
    return this.gap;
  }

  async acquire(): Promise<void> {
    do {
      const now = Date.now();
      const start = Math.max(now, this.nextStart, this.pausedUntil);
      this.nextStart = start + this.gap;
      await sleep(start - now);
    } while (Date.now() < this.pausedUntil);
  }

  success(): void {
    this.strikes = 0;
    if (++this.okStreak >= 200 && this.gap > this.minGap) {
      this.gap = Math.max(this.minGap, this.gap - 5);
      this.okStreak = 0;
    }
  }

  rateLimited(retryAfterMs: number): void {
    this.okStreak = 0;
    const now = Date.now();
    if (now < this.pausedUntil) {
      return;
    }
    this.strikes++;
    this.pauses++;
    this.gap = Math.min(this.maxGap, Math.round(this.gap * 1.1));
    const pause = Math.min(retryAfterMs * 2 ** (this.strikes - 1), 300_000) + 2000;
    this.pausedUntil = now + pause;
    log(`  rate limited: pausing all requests ${pause}ms, gap now ${this.gap}ms`);
  }
}

export class AsyncQueue<T> {
  private items: Array<T> = [];
  private head = 0;
  private readonly waiters: Array<(item: T | null) => void> = [];
  private closed = false;

  get size(): number {
    return this.items.length - this.head;
  }

  push(item: T): void {
    if (this.closed) {
      throw new Error("AsyncQueue is closed");
    }
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter(item);
    } else {
      this.items.push(item);
    }
  }

  close(): void {
    this.closed = true;
    for (const waiter of this.waiters.splice(0)) {
      waiter(null);
    }
  }

  take(): Promise<T | null> {
    const item = this.items[this.head];
    if (item !== undefined) {
      this.head++;
      if (this.head > 4096 && this.head * 2 > this.items.length) {
        this.items = this.items.slice(this.head);
        this.head = 0;
      }
      return Promise.resolve(item);
    }
    if (this.closed) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      this.waiters.push(resolve);
    });
  }
}
