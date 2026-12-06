import { beforeEach, describe, expect, it } from "vite-plus/test";

import { COMMAND_WINDOW_MS, HaremTracker } from "../src/harem-tracker.ts";

const guildId = "100000000000000001";
const channelId = "200000000000000002";
const userId = "300000000000000003";
const target = { syncId: "sync-1", guildId, userId };

let tracker: HaremTracker;

beforeEach(() => {
  tracker = new HaremTracker();
  tracker.setListening([target]);
});

function command(content = "$mm", at = 0, from = userId) {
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
  it("matches a listened user's $mm to Mudae's reply", () => {
    expect(command()).toBe(true);
    expect(reply()).toEqual({ target, commandId: "command-0" });
    expect(tracker.tracked("m1")).toEqual(target);
  });

  it("ignores users nobody listens for", () => {
    expect(command("$mm", 0, "999")).toBe(false);
    expect(reply()).toBeNull();
  });

  it("ignores other commands", () => {
    expect(command("$mm Re:Zero")).toBe(false);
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

  it("answers each $mm with the reply that came after it", () => {
    command("$mm", 0);
    command("$mm", 500);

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

  it("ignores the reply to a $mm sent before the sync timed out", () => {
    command();

    tracker.setListening([]);

    expect(reply()).toBeNull();
    expect(tracker.tracked("m1")).toBeNull();
  });

  it("ignores the reply to a $mm of a sync that was replaced", () => {
    command();

    tracker.setListening([{ ...target, syncId: "sync-2" }]);

    expect(reply()).toBeNull();
  });

  it("forgets a sync the worker refused", () => {
    command();
    reply();

    tracker.forget("sync-1");

    expect(tracker.tracked("m1")).toBeNull();
    expect(command()).toBe(false);
  });
});
