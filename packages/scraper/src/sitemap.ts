import { BASE } from "./browser.ts";
import type { Fetcher } from "./browser.ts";

export interface SitemapEntry {
  id: string;
  url: string;
  name: string;
  lastmod: string | null;
}

export type SitemapKind = "character" | "series";

const URLS = {
  character:
    /<url>\s*<loc>(https:\/\/mudae\.net\/character\/([^/<]+)\/([^<]*))<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g,
  series:
    /<url>\s*<loc>(https:\/\/mudae\.net\/series\/([^/<]+)\/([^<]*))<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g,
} satisfies Record<SitemapKind, RegExp>;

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

export function parseSitemap(xml: string, kind: SitemapKind): Array<SitemapEntry> {
  return [...xml.matchAll(URLS[kind])].flatMap(([, loc, id, slug, lastmod]) =>
    loc === undefined || id === undefined || slug === undefined
      ? []
      : [
          {
            id,
            url: unescapeXml(loc),
            name: decodeSlug(unescapeXml(slug)),
            lastmod: lastmod?.slice(0, 10) ?? null,
          },
        ],
  );
}

export async function forEachSitemapBatch(
  fetcher: Fetcher,
  kind: SitemapKind,
  onBatch: (batch: Array<SitemapEntry>, file: string) => Promise<void> | void,
): Promise<number> {
  const index = (await fetcher.text(`${BASE}/sitemap.xml`)).text;
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(([, loc]) =>
    loc === undefined ? [] : [unescapeXml(loc)],
  );
  let total = 0;
  for (const file of files) {
    const batch = parseSitemap((await fetcher.text(file)).text, kind);
    total += batch.length;
    await onBatch(batch, file);
  }
  return total;
}
