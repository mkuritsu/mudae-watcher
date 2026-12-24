import { describe, expect, it } from "vite-plus/test";

import { ImportedCharacter } from "../src/admin.ts";

const rem = {
  id: "4190198",
  name: "Rem",
  uniqueName: "Rem {Re:Zero kara Hajimeru Isekai Seikatsu}",
  series: "Re:Zero kara Hajimeru Isekai Seikatsu",
  gender: "female",
  imageUrl: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
};

describe("ImportedCharacter", () => {
  it.each(["4190198", "event1401035"])("accepts the character ID %s", (id) => {
    expect(ImportedCharacter.safeParse({ ...rem, id }).success).toBe(true);
  });

  it.each([null, undefined, "not a url"])("rejects the image %s", (imageUrl) => {
    expect(ImportedCharacter.safeParse({ ...rem, imageUrl }).success).toBe(false);
  });

  it.each([null, undefined, "", "Female"])("rejects the gender %s", (gender) => {
    expect(ImportedCharacter.safeParse({ ...rem, gender }).success).toBe(false);
  });

  it("rejects an empty unique name", () => {
    expect(ImportedCharacter.safeParse({ ...rem, uniqueName: "" }).success).toBe(false);
  });
});
