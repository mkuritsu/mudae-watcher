import type { ChatMessage } from "@mudae-watcher/api-contract";

export function mergeMessages(
  known: ReadonlyArray<ChatMessage>,
  incoming: ReadonlyArray<ChatMessage>,
): Array<ChatMessage> {
  const byId = new Map([...known, ...incoming].map((message) => [message.id, message]));
  return [...byId.values()].toSorted((a, b) => a.id - b.id);
}
