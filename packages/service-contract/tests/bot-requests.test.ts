import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { BotAnswer, BotReply, BotRequest, WorkerMessage } from "../src/bot-requests.ts";

const user = {
  userId: "123456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

describe("WorkerMessage", () => {
  it("carries the syncs to listen for", () => {
    const message = { type: "listening", syncs: [] };

    expect(WorkerMessage.parse(message)).toStrictEqual(message);
  });

  it("carries a question for the bot", () => {
    const message = {
      type: "request",
      id: "r1",
      request: { kind: "get-member", guildId: "1", userId: "2" },
    };

    expect(WorkerMessage.parse(message)).toStrictEqual(message);
  });

  it("rejects an unknown question", () => {
    expect(
      WorkerMessage.safeParse({ type: "request", id: "r1", request: { kind: "ban", guildId: "1" } })
        .success,
    ).toBe(false);
  });
});

describe("BotReply", () => {
  it.each([
    { kind: "members", members: [user] },
    { kind: "member", member: user },
    { kind: "member", member: null },
    { kind: "failed" },
  ])("accepts the answer %o", (answer) => {
    const reply = { type: "reply", id: "r1", answer };

    expect(BotReply.parse(reply)).toStrictEqual(reply);
  });
});

describe("compiled schemas", () => {
  it.each(Object.entries({ BotRequest, BotAnswer, WorkerMessage, BotReply }))(
    "%s uses only compilable features",
    (_, schema) => {
      expect(() => compile(schema, { strict: true })).not.toThrow();
    },
  );
});
