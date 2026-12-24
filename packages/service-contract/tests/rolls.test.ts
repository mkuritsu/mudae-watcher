import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  MAX_ROLLS_PER_REQUEST,
  RecordRollsRequest,
  RecordRollsResponse,
  Roll,
} from "../src/rolls.ts";

const roll = {
  at: "2026-12-05T12:00:00.000Z",
  user: {
    userId: "123456789012345678",
    username: "someone",
    displayName: "Someone",
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  },
  characterId: "7097270",
  kakera: 345,
};

describe("RecordRollsRequest", () => {
  it("accepts rolls, also by someone unknown", () => {
    const request = { rolls: [roll, { ...roll, user: null }] };

    expect(RecordRollsRequest.parse(request)).toStrictEqual(request);
  });

  it.each([
    ["no rolls", []],
    ["too many rolls", Array.from({ length: MAX_ROLLS_PER_REQUEST + 1 }, () => roll)],
    ["a character ID that is not numeric", [{ ...roll, characterId: "x" }]],
    ["a roll without its time", [{ ...roll, at: undefined }]],
  ])("rejects %s", (_, rolls) => {
    expect(RecordRollsRequest.safeParse({ rolls }).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(Object.entries({ Roll, RecordRollsRequest, RecordRollsResponse }))(
    "%s uses only compilable features",
    (_, schema) => {
      expect(() => compile(schema, { strict: true })).not.toThrow();
    },
  );
});
