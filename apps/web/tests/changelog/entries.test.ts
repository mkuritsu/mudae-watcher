import { describe, expect, it } from "vite-plus/test";

import { CHANGELOG, toEntries } from "../../src/changelog/entries.ts";

const Content = () => null;
const frontmatter = { title: "Something", date: "2026-12-21" };

describe("changelog entries", () => {
  it("numbers its files one after another, in the order of their dates", () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    expect(CHANGELOG.map(({ version }) => version)).toEqual(
      CHANGELOG.map((_, index) => CHANGELOG.length - index),
    );
    const dates = CHANGELOG.map(({ date }) => date);
    expect(dates).toEqual(dates.toSorted().toReversed());
  });

  it("orders entries of the same day by number, newest first", () => {
    const entries = toEntries({
      "/changelog/0009-first.mdx": { default: Content, frontmatter },
      "/changelog/0010-second.mdx": { default: Content, frontmatter },
    });
    expect(entries.map(({ version }) => version)).toEqual([10, 9]);
  });

  it("names the file that is wrong", () => {
    expect(() =>
      toEntries({ "/changelog/new-thing.mdx": { default: Content, frontmatter } }),
    ).toThrow("/changelog/new-thing.mdx must be named like");
    expect(() =>
      toEntries({
        "/changelog/0001-a.mdx": { default: Content, frontmatter: { title: "A", date: "21/12" } },
      }),
    ).toThrow("/changelog/0001-a.mdx has invalid frontmatter");
  });
});
