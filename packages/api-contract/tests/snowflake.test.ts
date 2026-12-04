import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { Snowflake } from "../src/snowflake.ts";

describe("Snowflake", () => {
  it.each(["123456789012345678", "12345678901234567", "12345678901234567890"])(
    "accepts %s",
    (id) => {
      expect(Snowflake.safeParse(id).success).toBe(true);
    },
  );

  it.each(["", "1234", "123456789012345678901", "12345678901234567a", " 123456789012345678"])(
    "rejects %j",
    (id) => {
      expect(Snowflake.safeParse(id).success).toBe(false);
    },
  );

  it("uses only compilable features", () => {
    expect(() => compile(Snowflake, { strict: true })).not.toThrow();
  });
});
