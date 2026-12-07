import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  BotSyncMessage,
  HaremCharacter,
  ListeningSync,
  RecordHaremPageRequest,
  RecordHaremPageResponse,
  SyncParams,
} from "../src/syncs.ts";

const user = {
  userId: "123456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

const page = {
  user,
  channelId: "200000000000000002",
  messageId: "300000000000000003",
  page: 2,
  pageCount: 3,
  characters: [
    { name: "Megumi Sakura", kakera: 512 },
    { name: "Tsubame Koyasu", kakera: null },
  ],
};

describe("RecordHaremPageRequest", () => {
  it("accepts a page", () => {
    expect(RecordHaremPageRequest.parse(page)).toStrictEqual(page);
  });

  it("accepts the embed's thumbnail", () => {
    const withImage = { ...page, imageUrl: "https://mudae.net/uploads/1/a.png" };

    expect(RecordHaremPageRequest.parse(withImage)).toStrictEqual(withImage);
  });

  it("accepts an empty page", () => {
    expect(RecordHaremPageRequest.parse({ ...page, characters: [] })).toStrictEqual({
      ...page,
      characters: [],
    });
  });

  it.each([
    ["page 0", { ...page, page: 0 }],
    ["a fractional page", { ...page, page: 1.5 }],
    ["no pages", { ...page, pageCount: 0 }],
    ["an empty name", { ...page, characters: [{ name: "", kakera: 1 }] }],
    ["negative kakera", { ...page, characters: [{ name: "Rem", kakera: -1 }] }],
    ["fractional kakera", { ...page, characters: [{ name: "Rem", kakera: 1.5 }] }],
    ["names without kakera", { ...page, characters: undefined, names: ["Rem"] }],
    ["a thumbnail that is not https", { ...page, imageUrl: "http://mudae.net/a.png" }],
  ])("rejects %s", (_, body) => {
    expect(RecordHaremPageRequest.safeParse(body).success).toBe(false);
  });
});

describe("BotSyncMessage", () => {
  it("accepts the list of syncs to listen for", () => {
    const message = {
      type: "listening",
      syncs: [{ syncId: "abc", guildId: "1", userId: "2", requesterId: "3" }],
    };

    expect(BotSyncMessage.parse(message)).toStrictEqual(message);
  });
});

describe("compiled schemas", () => {
  it.each(
    Object.entries({
      ListeningSync,
      BotSyncMessage,
      SyncParams,
      HaremCharacter,
      RecordHaremPageRequest,
      RecordHaremPageResponse,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
