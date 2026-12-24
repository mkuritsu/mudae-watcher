import type { Roll } from "@mudae-watcher/service-contract";
import { MAX_ROLLS_PER_REQUEST } from "@mudae-watcher/service-contract";

export const BATCH_DELAY_MS = 5000;

type Batch = { rolls: Array<Roll>; timer: ReturnType<typeof setTimeout> };

export class RollBatcher {
  readonly #send: (guildId: string, rolls: Array<Roll>) => Promise<void>;
  readonly #batches = new Map<string, Batch>();
  readonly #sending = new Set<Promise<void>>();

  constructor(send: (guildId: string, rolls: Array<Roll>) => Promise<void>) {
    this.#send = send;
  }

  add(guildId: string, roll: Roll): void {
    const batch = this.#batches.get(guildId) ?? this.#open(guildId);
    batch.rolls.push(roll);
    if (batch.rolls.length >= MAX_ROLLS_PER_REQUEST) {
      this.#flush(guildId);
    }
  }

  async flushAll(): Promise<void> {
    for (const guildId of this.#batches.keys()) {
      this.#flush(guildId);
    }
    await Promise.all(this.#sending);
  }

  #open(guildId: string): Batch {
    const timer = setTimeout(() => {
      this.#flush(guildId);
    }, BATCH_DELAY_MS);
    const batch: Batch = { rolls: [], timer };
    this.#batches.set(guildId, batch);
    return batch;
  }

  #flush(guildId: string): void {
    const batch = this.#batches.get(guildId);
    if (!batch) {
      return;
    }
    clearTimeout(batch.timer);
    this.#batches.delete(guildId);
    const sending = this.#send(guildId, batch.rolls).finally(() => {
      this.#sending.delete(sending);
    });
    this.#sending.add(sending);
  }
}
