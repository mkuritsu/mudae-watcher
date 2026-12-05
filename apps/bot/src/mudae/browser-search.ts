import type { Browser } from "puppeteer";

import type { FoundCharacter } from "./search.ts";
import { characterSearchUrl, parseCharacterSearch, pickCharacter } from "./search.ts";

export type CharacterSearch = {
  findCharacter(name: string): Promise<FoundCharacter | null>;
};

// Imported on first use: puppeteer is a dev dependency, only needed by development commands.
async function launch(): Promise<Browser> {
  const { launch: launchBrowser } = await import("puppeteer");
  return launchBrowser();
}

export function createBrowserCharacterSearch(): CharacterSearch {
  let browser: Promise<Browser> | undefined;

  async function openBrowser(): Promise<Browser> {
    browser ??= launch();
    try {
      const opened = await browser;
      if (opened.connected) {
        return opened;
      }
    } catch (error: unknown) {
      browser = undefined;
      throw error;
    }
    browser = launch();
    return browser;
  }

  return {
    async findCharacter(name) {
      const opened = await openBrowser();
      const page = await opened.newPage();
      try {
        await page.setUserAgent({
          userAgent: (await opened.userAgent()).replace("HeadlessChrome", "Chrome"),
        });
        const url = characterSearchUrl(name);
        const response = await page.goto(url.href);
        if (!response?.ok()) {
          throw new Error(`GET ${url.href} failed with ${response?.status() ?? "no response"}`);
        }
        return pickCharacter(parseCharacterSearch(await response.json()), name);
      } finally {
        await page.close();
      }
    },
  };
}
