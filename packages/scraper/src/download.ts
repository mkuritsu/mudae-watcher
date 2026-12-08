import fs from "node:fs/promises";
import path from "node:path";

import type { Character, CharacterImage } from "./types.ts";
import { errorMessage, log, sleep } from "./util.ts";

const PARALLEL = 8;

/**
 * Download images to `<dir>/<rank>-<id>-<name>/<number>-<imageId>.<ext>` and
 * set `localPath` on each image. Files already on disk are skipped.
 */
export function imageDownloader(
  dir: string,
  userAgent: string,
  referer: string,
): (characters: Array<Character>) => Promise<void> {
  log(`Downloading images to ${dir}`);
  let done = 0;
  return async (characters) => {
    const jobs: Array<{ image: CharacterImage; url: string; file: string }> = [];
    for (const c of characters) {
      const folder = path.join(
        dir,
        `${c.rank ?? "x"}-${c.id}-${(c.name ?? "unknown").replaceAll(/[^\w-]+/g, "_")}`,
      );
      for (const image of c.images) {
        if (!image.url) {
          continue;
        }
        const ext = path.extname(new URL(image.url).pathname) || ".png";
        const id = (image.id ?? "image").replace(/\.\w+$/, "");
        const file = path.join(folder, `${String(image.number ?? 0).padStart(3, "0")}-${id}${ext}`);
        image.localPath = file;
        jobs.push({ image, url: image.url, file });
      }
    }

    let next = 0;
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        while (next < jobs.length) {
          const job = jobs[next++];
          if (!job) {
            break;
          }
          if (!(await exists(job.file))) {
            await fetchToFile(job, userAgent, referer);
          }
          if (++done % 1000 === 0) {
            log(`  ${done} images downloaded`);
          }
        }
      }),
    );
  };
}

async function fetchToFile(
  job: { image: CharacterImage; url: string; file: string },
  userAgent: string,
  referer: string,
  attempts = 3,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(job.url, {
        headers: { "User-Agent": userAgent, Referer: referer },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      await fs.mkdir(path.dirname(job.file), { recursive: true });
      await fs.writeFile(job.file, Buffer.from(await res.arrayBuffer()));
      return;
    } catch (error) {
      if (attempt >= attempts) {
        log(`  failed ${job.url}: ${errorMessage(error)}`);
        job.image.localPath = null;
        return;
      }
      await sleep(1000 * attempt);
    }
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}
