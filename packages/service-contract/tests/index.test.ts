import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import { AddRegistrationRequest, ApiError } from "../src/index.ts";
import { AddRegistrationRequest as RegistrationsAddRegistrationRequest } from "../src/registrations.ts";

describe("index", () => {
  it("re-exports the registration schemas", () => {
    expect(AddRegistrationRequest).toBe(RegistrationsAddRegistrationRequest);
  });

  it("ApiError uses only compilable features", () => {
    expect(() => compile(ApiError, { strict: true })).not.toThrow();
  });
});
