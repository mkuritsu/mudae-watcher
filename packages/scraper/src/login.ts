import fs from "node:fs/promises";
import path from "node:path";

import type { Cookie, CookieData } from "puppeteer";
import { z } from "zod";

import { BASE, Fetcher } from "./browser.ts";
import type { Session } from "./browser.ts";
import { parseDocument } from "./html.ts";
import { log } from "./util.ts";

const sessionCookie = z.object({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string(),
  expires: z.number(),
  httpOnly: z.boolean(),
  secure: z.boolean(),
  sameSite: z.enum(["Strict", "Lax", "None", "Default"]).nullable(),
});

type SessionCookie = z.infer<typeof sessionCookie>;

const sessionFile = z.object({ savedAt: z.string(), cookies: z.array(sessionCookie).min(1) });

export const isMudaeCookie = ({ domain }: Cookie): boolean =>
  domain === "mudae.net" || domain.endsWith(".mudae.net");

export async function writeSessionFile(file: string, cookies: Array<Cookie>): Promise<void> {
  const saved: Array<SessionCookie> = cookies.map((cookie) => ({
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    expires: cookie.expires,
    httpOnly: cookie.httpOnly ?? false,
    secure: cookie.secure,
    sameSite: cookie.sameSite ?? null,
  }));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(
    file,
    JSON.stringify({ savedAt: new Date().toISOString(), cookies: saved }, null, 2),
    { mode: 0o600 },
  );
}

export async function readSessionFile(file: string): Promise<Array<SessionCookie>> {
  const parsed = sessionFile.safeParse(JSON.parse(await fs.readFile(file, "utf8")));
  if (!parsed.success) {
    throw new Error(`${file} is not a session saved by the login script: ${parsed.error.message}`);
  }
  return parsed.data.cookies;
}

function toCookieData({ expires, sameSite, ...cookie }: SessionCookie): CookieData {
  const data: CookieData = cookie;
  if (expires > 0) {
    data.expires = expires;
  }
  if (sameSite !== null) {
    data.sameSite = sameSite;
  }
  return data;
}

export async function logIn(session: Session, cookies: Array<SessionCookie>): Promise<void> {
  await session.browser.setCookie(...cookies.map(toCookieData));
  const fetcher = await Fetcher.open(session);
  try {
    const { body } = parseDocument((await fetcher.text(`${BASE}/`)).text);
    if (body.getAttribute("data-logged-in") !== "true") {
      throw new Error(
        "The --session is not logged in to mudae.net (it may have expired): run the login script again",
      );
    }
    if (body.getAttribute("data-adult") !== "true") {
      throw new Error(
        `The --session account does not show adult content: enable it in ${BASE}/settings`,
      );
    }
  } finally {
    await fetcher.close();
  }
  log("Logged in from --session; adult characters and series will be scraped");
}
