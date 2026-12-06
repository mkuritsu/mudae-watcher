import type { ListeningSync } from "@mudae-watcher/service-contract";

import { isHaremCommand } from "./mudae/harem.ts";

// Mudae answers within seconds; an older command is assumed to have gone unanswered.
export const COMMAND_WINDOW_MS = 15_000;

export type HaremTarget = { syncId: string; guildId: string; userId: string };

export type UserMessage = {
  guildId: string;
  channelId: string;
  messageId: string;
  userId: string;
  content: string;
  at: number;
};

export type MudaeMessage = {
  guildId: string;
  channelId: string;
  messageId: string;
  at: number;
};

// `commandId`: the user's `$mm` message that Mudae answered.
export type HaremReply = { target: HaremTarget; commandId: string };

type PendingCommand = { target: HaremTarget; messageId: string; at: number };

function userKey(guildId: string, userId: string) {
  return `${guildId}:${userId}`;
}

// Finds the `$mm` replies of the users whose syncs the worker is waiting for. Mudae does not say
// who a harem belongs to, so a reply is matched to the oldest `$mm` sent before it in its channel.
export class HaremTracker {
  private listening = new Map<string, HaremTarget>();
  private readonly commands = new Map<string, Array<PendingCommand>>();
  private readonly messages = new Map<string, HaremTarget>();

  setListening(syncs: ReadonlyArray<ListeningSync>): void {
    this.listening = new Map(
      syncs.map(({ syncId, guildId, userId }) => [
        userKey(guildId, userId),
        { syncId, guildId, userId },
      ]),
    );
    const syncIds = new Set(syncs.map(({ syncId }) => syncId));
    for (const [messageId, target] of this.messages) {
      if (!syncIds.has(target.syncId)) {
        this.messages.delete(messageId);
      }
    }
  }

  isListening(): boolean {
    return this.listening.size > 0;
  }

  noteCommand(message: UserMessage): boolean {
    const target = this.listening.get(userKey(message.guildId, message.userId));
    if (!target || !isHaremCommand(message.content)) {
      return false;
    }
    const pending = this.recentCommands(message.channelId, message.at);
    pending.push({ target, messageId: message.messageId, at: message.at });
    this.commands.set(message.channelId, pending);
    return true;
  }

  // The sync a new Mudae message belongs to, if it answers a pending `$mm`.
  claimReply(message: MudaeMessage): HaremReply | null {
    const pending = this.recentCommands(message.channelId, message.at);
    const command = pending.shift();
    this.commands.set(message.channelId, pending);
    if (
      !command ||
      command.target.guildId !== message.guildId ||
      !this.isListeningTo(command.target)
    ) {
      return null;
    }
    this.messages.set(message.messageId, command.target);
    return { target: command.target, commandId: command.messageId };
  }

  tracked(messageId: string): HaremTarget | null {
    return this.messages.get(messageId) ?? null;
  }

  forget(syncId: string): void {
    for (const [messageId, target] of this.messages) {
      if (target.syncId === syncId) {
        this.messages.delete(messageId);
      }
    }
    for (const [key, target] of this.listening) {
      if (target.syncId === syncId) {
        this.listening.delete(key);
      }
    }
  }

  private isListeningTo({ guildId, userId, syncId }: HaremTarget) {
    return this.listening.get(userKey(guildId, userId))?.syncId === syncId;
  }

  private recentCommands(channelId: string, now: number): Array<PendingCommand> {
    return (this.commands.get(channelId) ?? []).filter(({ at }) => now - at <= COMMAND_WINDOW_MS);
  }
}
