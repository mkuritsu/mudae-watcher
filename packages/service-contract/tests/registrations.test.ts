import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  AddRegistrationRequest,
  AddRegistrationResponse,
  ListRegistrationsResponse,
  Registration,
  RemoveRegistrationParams,
  RemoveRegistrationResponse,
} from "../src/registrations.ts";

describe("Registration", () => {
  it("requires an ISO 8601 timestamp", () => {
    const guildId = "123456789012345678";

    expect(
      Registration.safeParse({ guildId, registeredAt: "2026-12-04T12:00:00.000Z" }).success,
    ).toBe(true);
    expect(Registration.safeParse({ guildId, registeredAt: "yesterday" }).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it("strips unknown keys like the runtime parser", () => {
    expect(
      AddRegistrationRequest.parse({ guildId: "123456789012345678", extra: true }),
    ).toStrictEqual({ guildId: "123456789012345678" });
  });

  it.each(
    Object.entries({
      Registration,
      ListRegistrationsResponse,
      AddRegistrationRequest,
      AddRegistrationResponse,
      RemoveRegistrationParams,
      RemoveRegistrationResponse,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
