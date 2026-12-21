import type { ComponentProps, ComponentType } from "react";
import { z } from "zod";

// What the elements an entry's MDX renders are replaced with.
export type EntryComponents = {
  h2: ComponentType<ComponentProps<"h2">>;
  a: ComponentType<ComponentProps<"a">>;
};
type EntryContent = ComponentType<{ components: EntryComponents }>;

const Frontmatter = z.object({ title: z.string().min(1), date: z.iso.date() });
const FILE_NAME = /\/(\d{4})-[a-z\d-]+\.mdx$/;

type EntryModule = { default: EntryContent; frontmatter?: unknown };

export type ChangelogEntry = {
  // The number its file name starts with; browsers remember the last one read by it.
  version: number;
  date: string;
  title: string;
  Content: EntryContent;
};

function toEntry([path, module]: [string, EntryModule]): ChangelogEntry {
  const version = FILE_NAME.exec(path)?.[1];
  if (version === undefined) {
    throw new Error(`${path} must be named like 0001-some-change.mdx`);
  }
  const frontmatter = Frontmatter.safeParse(module.frontmatter);
  if (!frontmatter.success) {
    throw new Error(`${path} has invalid frontmatter:\n${z.prettifyError(frontmatter.error)}`);
  }
  return { version: Number(version), ...frontmatter.data, Content: module.default };
}

// Newest first.
export function toEntries(modules: Record<string, EntryModule>): Array<ChangelogEntry> {
  return Object.entries(modules)
    .map(toEntry)
    .toSorted((a, b) => b.version - a.version);
}

export const CHANGELOG: ReadonlyArray<ChangelogEntry> = toEntries(
  import.meta.glob<EntryModule>("../../changelog/*.mdx", { eager: true }),
);
