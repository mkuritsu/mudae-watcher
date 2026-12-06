import type { Guild } from "@mudae-watcher/api-contract";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { GuildIcon } from "../../src/components/guild-icon.tsx";

const guild: Guild = {
  id: "100000000000000001",
  name: "Harem Enjoyers",
  iconUrl: "https://cdn.discordapp.com/icons/100000000000000001/abc.webp?size=256",
  registered: true,
  canManage: false,
};

afterEach(() => {
  cleanup();
});

describe("GuildIcon", () => {
  it("shows the server icon", () => {
    const { container } = render(<GuildIcon guild={guild} size="md" />);

    expect(container.querySelector("img")?.getAttribute("src")).toBe(guild.iconUrl);
  });

  it("falls back to initials without an icon", () => {
    const { container } = render(<GuildIcon guild={{ ...guild, iconUrl: null }} size="md" />);

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("HE");
  });

  it("falls back to initials when the icon fails to load", () => {
    const { container } = render(<GuildIcon guild={guild} size="lg" />);

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    if (img) {
      fireEvent.error(img);
    }

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("HE");
  });
});
