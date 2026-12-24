import type { GuildUser } from "@mudae-watcher/service-contract";

import { isRollCommand } from "./mudae/roll-command.ts";

export const ROLL_WINDOW_MS = 15_000;

export type RollCommand = {
  channelId: string;
  user: GuildUser;
  content: string;
  at: number;
};

type PendingRoll = Pick<RollCommand, "user" | "at">;

export class RollerTracker {
  readonly #pending = new Map<string, Array<PendingRoll>>();

  noteCommand({ channelId, user, content, at }: RollCommand): void {
    if (isRollCommand(content)) {
      this.#pending.set(channelId, [...this.#recent(channelId, at), { user, at }]);
    }
  }

  takeRoller(channelId: string, at: number): GuildUser | null {
    const [oldest, ...rest] = this.#recent(channelId, at);
    this.#keep(channelId, rest);
    return oldest?.user ?? null;
  }

  noteRefusal(channelId: string, username: string, at: number): void {
    const pending = this.#recent(channelId, at);
    const refused = pending.findIndex((roll) => roll.user.username === username);
    this.#keep(
      channelId,
      pending.filter((_, index) => index !== refused),
    );
  }

  #recent(channelId: string, now: number): Array<PendingRoll> {
    return (this.#pending.get(channelId) ?? []).filter(({ at }) => now - at <= ROLL_WINDOW_MS);
  }

  #keep(channelId: string, pending: Array<PendingRoll>): void {
    if (pending.length > 0) {
      this.#pending.set(channelId, pending);
    } else {
      this.#pending.delete(channelId);
    }
  }
}
