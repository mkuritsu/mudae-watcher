import { filled, innerText, isAdultGated, isElement, parseDocument, text } from "./html.ts";
import type { Character, CharacterImage } from "./types.ts";

export function extractCharacterFromHtml(html: string, pageUrl: string): Character | null {
  const document = parseDocument(html);
  if (isAdultGated(document)) {
    return null;
  }
  const origin = new URL(pageUrl).origin;
  const pathname = new URL(pageUrl).pathname;

  const $ = <E extends Element = HTMLElement>(
    selector: string,
    root: ParentNode | null = document,
  ): E | null => root?.querySelector<E>(selector) ?? null;
  const $$ = <E extends Element = HTMLElement>(
    selector: string,
    root: ParentNode | null = document,
  ): Array<E> => (root ? [...root.querySelectorAll<E>(selector)] : []);
  const abs = (href: string | null | undefined): string | null =>
    href ? new URL(href, origin).href : null;
  const lastUpdated = (root: ParentNode | null): string | null =>
    $(".contribution-update[title^='Last updated']", root)
      ?.getAttribute("title")
      ?.replace("Last updated on ", "") ?? null;

  const aliases: Array<string> = [];
  let current = "";
  const flush = () => {
    if (current.trim()) {
      aliases.push(current.trim());
    }
    current = "";
  };
  for (const container of [$("#data-aliases > .data"), $("#data-more-aliases")]) {
    if (!container) {
      continue;
    }
    for (const node of container.childNodes) {
      if (node.nodeType === 3 /* TEXT_NODE */) {
        current += node.textContent ?? "";
        continue;
      }
      if (!isElement(node)) {
        continue;
      }
      const el = node;
      if (el.matches(".colored-separator")) {
        flush();
      } else if (el.matches(".spoiler")) {
        current += el.getAttribute("data-text") ?? "";
      } else if (!el.matches(".more, .spoiler-all, #data-more-aliases")) {
        current += el.textContent;
      }
    }
    flush();
  }

  const image = (img: HTMLImageElement): CharacterImage => {
    const url = abs(filled(img.getAttribute("src")) ?? img.getAttribute("data-src"));
    return {
      number: Number(img.getAttribute("data-number")) || null,
      id: img.getAttribute("data-id"),
      url,
      animated: /\.gif$/i.test(url ?? ""),
    };
  };

  const gallery = $$<HTMLImageElement>("#images img.charimage");
  const cover = $<HTMLImageElement>("#cover");
  const images = gallery.length ? gallery.map(image) : cover ? [image(cover)] : [];

  const nameEl = $("#character-name");
  $$(".material-icons", nameEl).forEach((icon) => icon.remove());
  const name = text(nameEl);
  const main = $("main");
  const uniqueName =
    filled(main?.getAttribute("data-name")?.trim()) ??
    filled(decodeURIComponent(pathname.split("/").pop() ?? "")) ??
    name;

  const descriptionLabels = $$("#data-description .description-tabs-header > *");

  return {
    id: main?.getAttribute("data-id") ?? "",
    name,
    uniqueName,
    gender: text($("#data-gender .data")),
    rank: Number(text($("#data-rank .data"))?.match(/\d+/)?.[0]) || null,
    seriesId:
      $("#series-name")
        ?.getAttribute("href")
        ?.match(/\/series\/(\d+)/)?.[1] ?? null,
    descriptions: $$("#data-description .description-tab").map((tab, index) => ({
      index,
      label: filled(text(descriptionLabels[index])),
      text: innerText($(".description-text", tab)) ?? text(tab),
    })),
    aliases,
    images,
    lastUpdated: {
      aliases: lastUpdated($("#data-aliases")),
      tags: lastUpdated($("#data-tags")),
      description: lastUpdated($("#data-description")),
      images: lastUpdated($("#images")),
      series: lastUpdated($("#series")),
      relatedCharacters: lastUpdated($("#characters")),
    },
  };
}
