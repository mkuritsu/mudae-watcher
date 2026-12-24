import { describe, expect, it } from "vite-plus/test";

import { ROLL_WINDOW_MS, RollerTracker } from "../src/roller-tracker.ts";

const alice = { channelId: "c1", userId: "1", username: "alice", content: "$wa", at: 0 };
const bob = { ...alice, userId: "2", username: "bob", at: 100 };

describe("RollerTracker", () => {
  it("matches rolls to the commands of their channel, oldest first", () => {
    const tracker = new RollerTracker();
    tracker.noteCommand(alice);
    tracker.noteCommand(bob);

    expect(tracker.takeRoller("c2", 200)).toBeNull();
    expect(tracker.takeRoller("c1", 200)).toBe("1");
    expect(tracker.takeRoller("c1", 200)).toBe("2");
    expect(tracker.takeRoller("c1", 200)).toBeNull();
  });

  it("ignores other messages and commands Mudae never answered", () => {
    const tracker = new RollerTracker();
    tracker.noteCommand({ ...alice, content: "$tu" });
    expect(tracker.takeRoller("c1", 100)).toBeNull();

    tracker.noteCommand(alice);
    expect(tracker.takeRoller("c1", ROLL_WINDOW_MS + 1)).toBeNull();
  });

  it("drops the command Mudae refused", () => {
    const tracker = new RollerTracker();
    tracker.noteCommand(alice);
    tracker.noteCommand(bob);
    tracker.noteRefusal("c1", "alice", 200);
    tracker.noteRefusal("c1", "someone", 200);

    expect(tracker.takeRoller("c1", 300)).toBe("2");
  });
});
