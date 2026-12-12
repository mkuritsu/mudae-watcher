import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { Command } from "commander";
import puppeteer from "puppeteer";
import type { Page } from "puppeteer";

import { BASE, launchBrowser } from "./browser.ts";
import { exitOnSignals, onInterrupt } from "./interrupt.ts";
import { isMudaeCookie, writeSessionFile } from "./login.ts";
import { baseDirectory, cliArgs, log } from "./util.ts";

const PROFILE_ARGS = ["--use-mock-keychain", "--password-store=basic"];

const args = new Command("login")
  .description(
    "Open Chrome to log in to mudae.net by hand, then save the session for `scrape --session`",
  )
  .option("--out <file>", "where to save the session", "data/mudae-cookies.json")
  .option("--chrome <path>", "the Chrome to log in with (default: Puppeteer's own Chrome)")
  .helpOption("-h, --help", "show this help and exit")
  .addHelpText(
    "after",
    "\nThe file logs in as your account: keep it private. --out resolves against the directory the command is run in.",
  )
  .parse(cliArgs, { from: "user" })
  .opts<{ out: string; chrome?: string }>();

async function listenForLogin(
  server: http.Server,
): Promise<{ port: number; loggedIn: Promise<void> }> {
  const loggedIn = new Promise<void>((resolve) => {
    server.on("request", (_request: http.IncomingMessage, response: http.ServerResponse) => {
      response.end("Logged in to mudae.net; saving the session.");
      resolve();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The login server has no port");
  }
  return { port: address.port, loggedIn };
}

async function writeLoginExtension(directory: string, port: number): Promise<void> {
  await fs.mkdir(directory);
  const manifest = {
    manifest_version: 3,
    name: "mudae-watcher login",
    version: "1",
    content_scripts: [{ matches: [`${BASE}/*`], js: ["logged-in.js"] }],
  };
  await fs.writeFile(path.join(directory, "manifest.json"), JSON.stringify(manifest));
  await fs.writeFile(
    path.join(directory, "logged-in.js"),
    `if (document.body.dataset.loggedIn === "true") location.replace("http://127.0.0.1:${port}/");\n`,
  );
}

async function logInByHand(
  chrome: string,
  profile: string,
  extension: string,
  loggedIn: Promise<void>,
): Promise<void> {
  const browser = spawn(
    chrome,
    [
      ...PROFILE_ARGS,
      `--user-data-dir=${profile}`,
      `--load-extension=${extension}`,
      "--no-first-run",
      "--no-default-browser-check",
      `${BASE}/login`,
    ],
    { stdio: "ignore" },
  );
  const exited = once(browser, "exit");
  const quit = async () => {
    browser.kill("SIGTERM");
    await exited;
  };
  const stopQuittingOnInterrupt = onInterrupt(quit);
  log("In the Chrome window that opened, log in to mudae.net (with a password or Discord),");
  log("ticking “Remember me”. The window closes by itself once you are logged in.");
  const outcome = await Promise.race([
    exited.then(() => "quit" as const),
    loggedIn.then(() => "logged in" as const),
  ]);
  if (outcome === "logged in") {
    await quit();
    log("Logged in; closed Chrome");
  }
  stopQuittingOnInterrupt();
}

async function enableAdultContent(page: Page): Promise<void> {
  await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  const found = await page.evaluate(() => {
    const checkbox = document.querySelector<HTMLInputElement>("form#profile #showAdultContent");
    if (checkbox === null) {
      return false;
    }
    checkbox.checked = true;
    return true;
  });
  if (!found) {
    throw new Error(`Adult content is off: enable it in ${BASE}/settings, then run login again`);
  }
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.evaluate(() => {
      const form = document.querySelector<HTMLFormElement>("form#profile");
      form?.requestSubmit(form.querySelector<HTMLButtonElement>("button[type=submit]"));
    }),
  ]);
}

async function accountState(page: Page): Promise<{ loggedIn: boolean; adult: boolean }> {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  return page.evaluate(() => ({
    loggedIn: document.body.dataset["loggedIn"] === "true",
    adult: document.body.dataset["adult"] === "true",
  }));
}

async function saveSession(chrome: string, profile: string, out: string): Promise<void> {
  const browser = await launchBrowser({
    executablePath: chrome,
    headless: true,
    userDataDir: profile,
    args: PROFILE_ARGS,
  });
  try {
    const page = await browser.newPage();
    await page.setUserAgent({
      userAgent: (await browser.userAgent()).replace("HeadlessChrome", "Chrome"),
    });
    const before = await accountState(page);
    if (!before.loggedIn) {
      throw new Error("The login did not last after Chrome quit: log in with “Remember me” ticked");
    }
    if (!before.adult) {
      await enableAdultContent(page);
      if (!(await accountState(page)).adult) {
        throw new Error(`Could not enable adult content: enable it in ${BASE}/settings`);
      }
      log("Enabled adult content in the account’s settings");
    }
    const cookies = (await browser.cookies()).filter(isMudaeCookie);
    await writeSessionFile(out, cookies);
    const expiries = cookies
      .filter(({ expires }) => expires > 0)
      .map(({ name, expires }) => `${name} until ${new Date(expires * 1000).toISOString()}`);
    log(`Saved the session to ${out}`);
    log(`  cookies: ${expiries.length ? expiries.join(", ") : "none with an expiry date"}`);
  } finally {
    await browser.close();
  }
}

const out = path.resolve(baseDirectory, args.out);
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mudae-login-"));
const removeDirectory = () => fs.rm(directory, { recursive: true, force: true });
onInterrupt(removeDirectory);
exitOnSignals();
const profile = path.join(directory, "profile");
const server = http.createServer();
try {
  const chrome = args.chrome ?? (await puppeteer.executablePath());
  const { port, loggedIn } = await listenForLogin(server);
  const extension = path.join(directory, "extension");
  await writeLoginExtension(extension, port);
  await logInByHand(chrome, profile, extension, loggedIn);
  await saveSession(chrome, profile, out);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  server.close();
  await removeDirectory();
}
