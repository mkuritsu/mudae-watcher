import { filled, innerText, isAdultGated, parseDocument, text } from "./html.ts";
import type { SeriesPage } from "./types.ts";

const pipes = (el: Element | null): Array<string> =>
  (text(el) ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

export function extractSeriesFromHtml(html: string, pageUrl: string): SeriesPage | null {
  const document = parseDocument(html);
  if (isAdultGated(document)) {
    return null;
  }

  const $ = (selector: string, root: ParentNode | null = document): Element | null =>
    root?.querySelector(selector) ?? null;
  const $$ = (selector: string, root: ParentNode | null = document): Array<Element> =>
    root ? [...root.querySelectorAll(selector)] : [];
  const lastUpdated = (root: ParentNode | null): string | null =>
    $(".contribution-update[title^='Last updated']", root)
      ?.getAttribute("title")
      ?.replace("Last updated on ", "") ?? null;

  const main = $("main");
  const cover = $("#cover img.cover");
  const coverSrc = filled(cover?.getAttribute("src")) ?? cover?.getAttribute("data-src");

  return {
    type: main?.getAttribute("data-type") ?? null,
    series: {
      id: main?.getAttribute("data-id") ?? "",
      name: filled(text($("#series-name"))) ?? main?.getAttribute("data-name") ?? null,
      rank: null,
      images: { cover: coverSrc ? new URL(coverSrc, pageUrl).href : null },
      types: pipes($("#data-categories .data")),
      genres: pipes($("#data-genres .data")),
      descriptions: $$("#data-description .description-tab").flatMap((tab) => {
        const description = filled(innerText($(".description-text", tab))) ?? filled(text(tab));
        return description === null ? [] : [description];
      }),
      lastUpdated: {
        aliases: lastUpdated($("#data-aliases")),
        description: lastUpdated($("#data-description")),
        relatedSeries: lastUpdated($("#series")),
      },
      parentBundleIds: $$("[id^='data-'][id$='-bundle'] .data a", $("#data")).flatMap((a) => {
        const id = a.getAttribute("href")?.match(/\/series\/(\d+)/)?.[1];
        return id === undefined ? [] : [id];
      }),
    },
  };
}
