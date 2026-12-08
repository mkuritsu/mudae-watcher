import { BASE } from "./browser.ts";
import type { Fetcher } from "./browser.ts";

export interface SitemapCharacter {
  id: string;
  url: string;
  uniqueName: string;
  lastmod: string | null;
}

const CHARACTER_URL =
  /<url>\s*<loc>(https:\/\/mudae\.net\/character\/([^/<]+)\/([^<]*))<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g;

const unescapeXml = (s: string): string =>
  s
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

const decodeSlug = (slug: string): string => {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
};

export function parseSitemapCharacters(xml: string): Array<SitemapCharacter> {
  return [...xml.matchAll(CHARACTER_URL)].flatMap(([, loc, id, slug, lastmod]) =>
    loc === undefined || id === undefined || slug === undefined
      ? []
      : [
          {
            id,
            url: unescapeXml(loc),
            uniqueName: decodeSlug(unescapeXml(slug)),
            lastmod: lastmod?.slice(0, 10) ?? null,
          },
        ],
  );
}

// The sitemap omits adult series; --all finds those through the search listing.
export async function forEachSitemapBatch(
  fetcher: Fetcher,
  onBatch: (batch: Array<SitemapCharacter>, file: string) => Promise<void> | void,
): Promise<number> {
  const index = (await fetcher.text(`${BASE}/sitemap.xml`)).text;
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(([, loc]) =>
    loc === undefined ? [] : [unescapeXml(loc)],
  );
  let total = 0;
  for (const file of files) {
    const batch = parseSitemapCharacters((await fetcher.text(file)).text);
    total += batch.length;
    await onBatch(batch, file);
  }
  return total;
}
