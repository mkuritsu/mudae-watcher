import type { ChatMessage } from "@mudae-watcher/api-contract";
import { expect, it } from "vite-plus/test";

import { mergeMessages } from "../../src/trading/chat.ts";

function message(id: number): ChatMessage {
  return { id, userId: "1", text: `message ${id}`, sentAt: "2026-12-24T12:00:00.000Z" };
}

it("keeps each message once, in order, when the whole chat comes again", () => {
  const known = [message(1), message(2)];

  expect(mergeMessages(known, [message(1), message(2), message(3)])).toStrictEqual([
    message(1),
    message(2),
    message(3),
  ]);
});
