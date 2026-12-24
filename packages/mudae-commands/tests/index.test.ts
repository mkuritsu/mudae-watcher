import { describe, expect, it } from "vite-plus/test";

import { discordName, joinNames, tradeCommands } from "../src/index.ts";

describe("discordName", () => {
  it("writes the series tag in parentheses", () => {
    expect(discordName("Rem {DN}")).toBe("Rem (DN)");
    expect(discordName("🪨 {BAPBAP}")).toBe("🪨 (BAPBAP)");
  });

  it("leaves a name without a series tag as it is", () => {
    expect(discordName("Emilia")).toBe("Emilia");
  });
});

describe("joinNames", () => {
  it("separates names with a dollar sign, as Mudae commands do", () => {
    expect(joinNames(["Rem {DN}", "Emilia", "Ram"])).toBe("Rem (DN)$Emilia$Ram");
  });

  it("writes a single name without a separator", () => {
    expect(joinNames(["Rem {DN}"])).toBe("Rem (DN)");
  });
});

describe("tradeCommands", () => {
  it("mentions the partner, who answers with their characters", () => {
    expect(tradeCommands("123", ["Rem {DN}", "Emilia"], ["Ram", "Kokoro {OP}"])).toEqual({
      proposer: "$trade <@123> Rem (DN)$Emilia",
      partner: "Ram$Kokoro (OP)",
    });
  });
});
