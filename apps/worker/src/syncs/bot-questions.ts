import type { BotAnswer, BotReply } from "@mudae-watcher/service-contract";

// Questions sent to the bot, waiting for its reply, which comes back as a separate socket message.
export class BotQuestions {
  private readonly pending = new Map<string, (answer: BotAnswer | null) => void>();
  private nextId = 0;

  // Null when `send` could not send the question or the bot did not answer in time.
  ask(send: (id: string) => boolean, timeoutMs: number): Promise<BotAnswer | null> {
    this.nextId += 1;
    const id = `${Date.now().toString(36)}-${this.nextId}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.settle(id, null);
      }, timeoutMs);
      this.pending.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      if (!send(id)) {
        this.settle(id, null);
      }
    });
  }

  // Ignores a reply to a question no longer waiting.
  answer(reply: BotReply): void {
    this.settle(reply.id, reply.answer);
  }

  private settle(id: string, answer: BotAnswer | null) {
    const resolve = this.pending.get(id);
    this.pending.delete(id);
    resolve?.(answer);
  }
}
