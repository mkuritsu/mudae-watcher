import { beforeEach, describe, expect, it } from "vite-plus/test";

import { COMMAND_WINDOW_MS, HaremTracker } from "../src/harem-tracker.ts";

const guildId = "100000000000000001";
const channelId = "200000000000000002";
const userId = "300000000000000003";
const requesterId = "400000000000000004";
const target = { syncId: "sync-1", guildId, userId, requesterId: userId };

let tracker: HaremTracker;

beforeEach(() => {
  tracker = new HaremTracker();
  tracker.setListening([target]);
});

function command(content = "$mmkm", at = 0, from = userId) {
  return tracker.noteCommand({
    guildId,
    channelId,
    messageId: `command-${at}`,
    userId: from,
    content,
    at,
  });
}

function reply(messageId = "m1", at = 1000, channel = channelId) {
  return tracker.claimReply({ guildId, channelId: channel, messageId, at });
}

describe("HaremTracker", () => {
  it("matches a listened user's $mmkm to Mudae's reply", () => {
    expect(command()).toBe(true);
    expect(reply()).toEqual({ target, commandId: "command-0" });
    expect(tracker.tracked("m1")).toEqual(target);
  });

  it("ignores users nobody listens for", () => {
    expect(command("$mmkm", 0, "999")).toBe(false);
    expect(reply()).toBeNull();
  });

  it("ignores other commands", () => {
    expect(command("$mmkm Re:Zero")).toBe(false);
    expect(reply()).toBeNull();
  });

  it("ignores replies in another channel", () => {
    command();

    expect(reply("m1", 1000, "elsewhere")).toBeNull();
    expect(reply("m2", 2000)).toEqual({ target, commandId: "command-0" });
  });

  it("forgets a command Mudae never answered", () => {
    command();

    expect(reply("m1", COMMAND_WINDOW_MS + 1)).toBeNull();
  });

  it("answers each $mmkm with the reply that came after it", () => {
    command("$mmkm", 0);
    command("$mmkm", 500);

    expect(reply("m1", 1000)?.commandId).toBe("command-0");
    expect(reply("m2", 1200)?.commandId).toBe("command-500");
  });

  it("matches one reply per command", () => {
    command();
    reply();

    expect(reply("m2", 2000)).toBeNull();
  });

  it("stops tracking messages of syncs that no longer listen", () => {
    command();
    reply();

    tracker.setListening([]);

    expect(tracker.tracked("m1")).toBeNull();
    expect(tracker.isListening()).toBe(false);
  });

  it("ignores the reply to a $mmkm sent before the sync timed out", () => {
    command();

    tracker.setListening([]);

    expect(reply()).toBeNull();
    expect(tracker.tracked("m1")).toBeNull();
  });

  it("ignores the reply to a $mmkm of a sync that was replaced", () => {
    command();

    tracker.setListening([{ ...target, syncId: "sync-2" }]);

    expect(reply()).toBeNull();
  });

  it("matches the $mmkm @owner of a member syncing someone else's harem", () => {
    const theirs = { syncId: "sync-2", guildId, userId, requesterId };
    tracker.setListening([theirs]);

    expect(command("$mmkm", 0, requesterId)).toBe(false);
    expect(command("$mmkm", 0, userId)).toBe(false);
    expect(command(`$mmkm <@${userId}>`, 0, userId)).toBe(false);
    expect(command(`$mmkm <@${userId}>`, 100, requesterId)).toBe(true);
    expect(reply()).toEqual({ target: theirs, commandId: "command-100" });
  });

  it("tells apart the syncs of one requester by whose harem they read", () => {
    const own = { syncId: "own", guildId, userId: requesterId, requesterId };
    const theirs = { syncId: "theirs", guildId, userId, requesterId };
    tracker.setListening([own, theirs]);

    command(`$mmkm <@!${userId}>`, 0, requesterId);
    command("$mmkm", 500, requesterId);

    expect(reply("m1", 1000)?.target).toEqual(theirs);
    expect(reply("m2", 1200)?.target).toEqual(own);
  });

  it("forgets a sync the worker refused", () => {
    command();
    reply();

    tracker.forget("sync-1");

    expect(tracker.tracked("m1")).toBeNull();
    expect(command()).toBe(false);
  });
});
