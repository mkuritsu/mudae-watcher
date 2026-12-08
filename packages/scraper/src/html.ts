import { parseHTML } from "linkedom";

const BLOCK_BREAKS = new Map([
  ["p", 2],
  ["div", 1],
  ["li", 1],
]);

export const isElement = (node: Node): node is Element => node.nodeType === 1;

export const filled = (value: string | null | undefined): string | null =>
  value === "" ? null : (value ?? null);

export const text = (el: Node | null | undefined): string | null =>
  el?.textContent?.replaceAll(/\s+/g, " ").trim() ?? null;

export const isAdultGated = (document: Document): boolean =>
  document.querySelector("#adult-warning") !== null;

export function parseDocument(html: string): Document {
  return parseHTML(html).document;
}

export function innerText(el: Element | null): string | null {
  if (!el) {
    return null;
  }
  // Numbers are block-boundary line breaks; adjacent ones collapse to the largest.
  const parts: Array<string | number> = [];
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3 /* TEXT_NODE */) {
        parts.push((child.textContent ?? "").replaceAll(/[ \t\n\r\f]+/g, " "));
        continue;
      }
      if (!isElement(child)) {
        continue;
      }
      const tag = child.tagName.toLowerCase();
      if (tag === "br") {
        parts.push("\n");
        continue;
      }
      const breaks = BLOCK_BREAKS.get(tag) ?? 0;
      if (breaks) {
        parts.push(breaks);
      }
      walk(child);
      if (breaks) {
        parts.push(breaks);
      }
    }
  };
  walk(el);
  let out = "";
  let pending = 0;
  for (const part of parts) {
    if (typeof part === "number") {
      pending = Math.max(pending, part);
      continue;
    }
    if (pending && out) {
      out = out.replace(/ +$/, "") + "\n".repeat(pending);
    }
    out += pending ? part.replace(/^ +/, "") : part;
    pending = 0;
  }
  return out.replaceAll(/ *\n */g, "\n").trim();
}
