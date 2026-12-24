import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  BotAnswer,
  BotReply,
  BotRequest,
  TextChannel,
  WorkerMessage,
} from "../src/bot-requests.ts";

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

describe("BotRequest", () => {
  const announcement = {
    guildId: "1",
    channelId: "55",
    proposerId: "2",
    partnerId: "3",
    url: "https://mudae.example/servers/1/trading/abc",
  };

  it.each([
    { kind: "list-channels", guildId: "1" },
    { kind: "announce-room", ...announcement },
    {
      kind: "announce-trade",
      ...announcement,
      agreed: true,
      commands: { proposer: "$trade <@3> Emilia", partner: "Ram" },
    },
  ])("accepts $kind", (request) => {
    expect(BotRequest.parse(request)).toStrictEqual(request);
  });

  it("rejects a trade without its commands", () => {
    const request = { kind: "announce-trade", ...announcement, agreed: true };

    expect(BotRequest.safeParse(request).success).toBe(false);
  });
});

describe("BotReply", () => {
  it.each([
    { kind: "members", members: [user] },
    { kind: "member", member: user },
    { kind: "member", member: null },
    {
      kind: "channels",
      channels: [
        { id: "55", name: "trades" },
        { id: "56", name: "Big trades", parentName: "trades" },
      ],
    },
    { kind: "announced" },
    { kind: "failed" },
  ])("accepts the answer %o", (answer) => {
    const reply = { type: "reply", id: "r1", answer };

    expect(BotReply.parse(reply)).toStrictEqual(reply);
  });
});

describe("compiled schemas", () => {
  it.each(Object.entries({ TextChannel, BotRequest, BotAnswer, WorkerMessage, BotReply }))(
    "%s uses only compilable features",
    (_, schema) => {
      expect(() => compile(schema, { strict: true })).not.toThrow();
    },
  );
});
