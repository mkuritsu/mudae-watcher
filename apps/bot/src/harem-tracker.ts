import type { ListeningSync } from "@mudae-watcher/service-contract";

import { haremCommandOwner } from "./mudae/harem.ts";

// Mudae answers within seconds; an older command is assumed to have gone unanswered.
export const COMMAND_WINDOW_MS = 15_000;

// `userId` owns the harem; `requesterId` sends the `$mmkm`.
export type HaremTarget = ListeningSync;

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

// `commandId`: the user's `$mmkm` message that Mudae answered.
export type HaremReply = { target: HaremTarget; commandId: string };

type PendingCommand = { target: HaremTarget; messageId: string; at: number };

function commandKey(guildId: string, requesterId: string, ownerId: string) {
  return `${guildId}:${requesterId}:${ownerId}`;
}

// Finds the `$mmkm` replies of the harems whose syncs the worker is waiting for, each sent by the
// member who started the sync. Mudae does not say who a harem belongs to, so a reply is matched to
// the oldest `$mmkm` sent before it in its channel.
export class HaremTracker {
  private listening = new Map<string, HaremTarget>();
  private readonly commands = new Map<string, Array<PendingCommand>>();
  private readonly messages = new Map<string, HaremTarget>();

  setListening(syncs: ReadonlyArray<ListeningSync>): void {
    this.listening = new Map(
      syncs.map((sync) => [commandKey(sync.guildId, sync.requesterId, sync.userId), sync]),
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
    const ownerId = haremCommandOwner(message.content, message.userId);
    const target =
      ownerId === null
        ? undefined
        : this.listening.get(commandKey(message.guildId, message.userId, ownerId));
    if (!target) {
      return false;
    }
    const pending = this.recentCommands(message.channelId, message.at);
    pending.push({ target, messageId: message.messageId, at: message.at });
    this.commands.set(message.channelId, pending);
    return true;
  }

  // The sync a new Mudae message belongs to, if it answers a pending `$mmkm`.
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

  private isListeningTo({ guildId, requesterId, userId, syncId }: HaremTarget) {
    return this.listening.get(commandKey(guildId, requesterId, userId))?.syncId === syncId;
  }

  private recentCommands(channelId: string, now: number): Array<PendingCommand> {
    return (this.commands.get(channelId) ?? []).filter(({ at }) => now - at <= COMMAND_WINDOW_MS);
  }
}
