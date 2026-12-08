import { once } from "node:events";
import { createWriteStream } from "node:fs";
import type { WriteStream } from "node:fs";
import fs from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { character } from "./types.ts";
import type { Character, Output } from "./types.ts";
import { exists } from "./util.ts";

const outputHeader = z.object({ scrapedAt: z.string() });

interface Line {
  text: string;
  start: number;
  end: number;
}

async function* scanLines(file: string): AsyncGenerator<Line> {
  const handle = await fs.open(file, "r");
  try {
    const chunk = Buffer.allocUnsafe(1 << 20);
    let carry = Buffer.alloc(0);
    let carryStart = 0;
    const readChunk = async () => (await handle.read(chunk, 0, chunk.length, null)).bytesRead;
    for (let bytesRead = await readChunk(); bytesRead; bytesRead = await readChunk()) {
      const buf = carry.length
        ? Buffer.concat([carry, chunk.subarray(0, bytesRead)])
        : chunk.subarray(0, bytesRead);
      let from = 0;
      for (let nl = buf.indexOf(10); nl !== -1; nl = buf.indexOf(10, from)) {
        yield {
          text: buf.toString("utf8", from, nl),
          start: carryStart + from,
          end: carryStart + nl,
        };
        from = nl + 1;
      }
      carryStart += from;
      carry = Buffer.from(buf.subarray(from));
    }
    if (carry.length) {
      yield {
        text: carry.toString("utf8"),
        start: carryStart,
        end: carryStart + carry.length,
      };
    }
  } finally {
    await handle.close();
  }
}

interface Span {
  start: number;
  end: number;
  json: string;
}

// Handles both the one-character-per-line output and the older pretty-printed one.
async function* outputRecords(
  file: string,
  onScrapedAt: (scrapedAt: string) => void,
): AsyncGenerator<Span> {
  let pretty: { start: number; lines: Array<string> } | null = null;
  let found = 0;
  let count = 0;
  for await (const { text, start } of scanLines(file)) {
    if (pretty) {
      pretty.lines.push(text.replace(/^( {4}}),$/, "$1"));
      if (/^ {4}},?$/.test(text)) {
        yield { start: pretty.start, end: start + 5, json: pretty.lines.join("\n") };
        pretty = null;
        found++;
      }
      continue;
    }
    const trimmed = text.trim();
    if (text === "    {") {
      pretty = { start, lines: [text] };
    } else if (trimmed.startsWith('{"id"')) {
      const json = trimmed.replace(/,$/, "");
      const offset = Buffer.byteLength(text.slice(0, text.indexOf("{")));
      yield { start: start + offset, end: start + offset + Buffer.byteLength(json), json };
      found++;
    } else if (!found && trimmed.startsWith('"scrapedAt"')) {
      onScrapedAt(outputHeader.parse(JSON.parse(`{${trimmed.replace(/,$/, "")}}`)).scrapedAt);
    } else if (!found && trimmed.startsWith('"count"')) {
      count = Number(trimmed.match(/\d+/)?.[0] ?? 0);
    }
  }
  if (!found && count) {
    throw new Error(`Could not read the ${count} characters in ${file}`);
  }
}

interface Ref {
  file: number;
  start: number;
  length: number;
  rank: number | null;
  scrapedOn: string | null;
  complete: boolean;
}

const isComplete = (c: Character): boolean => Boolean(c.id && c.name && c.uniqueName && c.seriesId);

const BATCH = 64;

/**
 * Characters live on disk (the previous output and the journal); memory only
 * holds a small reference per character, so a full catalog fits in a few MB.
 */
export class CharacterStore {
  private readonly refs = new Map<string, Ref>();
  private readonly files: Array<string> = [];
  private readonly defaultScrapedAt: Array<string | undefined> = [];
  private readonly days = new Map<string, string>();
  private readonly journalFile: number;
  private journal!: WriteStream;
  private journalBytes = 0;

  private constructor(journalFile: string) {
    this.journalFile = this.addFile(journalFile);
  }

  static journalPath(out: string): string {
    return `${out}.partial.jsonl`;
  }

  static async open(
    out: string,
    { resume }: { resume: boolean },
  ): Promise<{ store: CharacterStore; fromJournal: number; discardedJournal: boolean }> {
    const journalFile = CharacterStore.journalPath(out);
    const store = new CharacterStore(journalFile);
    const hadJournal = await exists(journalFile);
    let fromJournal = 0;
    if (resume) {
      if (await exists(out)) {
        await store.indexOutput(out);
      }
      if (hadJournal) {
        fromJournal = await store.indexJournal(journalFile);
      }
    }
    await store.openJournal(journalFile, resume);
    return { store, fromJournal, discardedJournal: hadJournal && !resume };
  }

  get size(): number {
    return this.refs.size;
  }

  isUpToDate(id: string, lastmod: string | null): boolean {
    const ref = this.refs.get(id);
    // Same-day lastmod counts as changed: it has no time of day.
    return (
      !!ref &&
      ref.complete &&
      (lastmod === null || (ref.scrapedOn !== null && ref.scrapedOn > lastmod))
    );
  }

  forgetIncomplete(id: string): void {
    if (this.refs.get(id)?.complete === false) {
      this.refs.delete(id);
    }
  }

  setRank(id: string, rank: number): void {
    const ref = this.refs.get(id);
    if (ref) {
      ref.rank = rank;
    }
  }

  async put(character: Character): Promise<void> {
    const line = `${JSON.stringify(character)}\n`;
    const length = Buffer.byteLength(line) - 1;
    this.index(character, this.journalFile, this.journalBytes, length);
    this.journalBytes += length + 1;
    if (!this.journal.write(line)) {
      await once(this.journal, "drain");
    }
  }

  async close(): Promise<void> {
    if (this.journal.writableFinished) {
      return;
    }
    this.journal.end();
    await once(this.journal, "finish");
  }

  /** Write every character sorted by rank; `onBatch` may change them before they are written. */
  async write(
    file: string,
    meta: Pick<Output, "source" | "scrapedAt">,
    onBatch?: (characters: Array<Character>) => Promise<void>,
  ): Promise<number> {
    await this.close();
    const sorted = [...this.refs].sort(
      ([idA, a], [idB, b]) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || idA.localeCompare(idB),
    );
    const handles: Array<FileHandle | undefined> = [];
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    const stream = createWriteStream(tmp);
    const write = async (chunk: string) => {
      if (!stream.write(chunk)) {
        await once(stream, "drain");
      }
    };
    try {
      await write(
        `{\n  "source": ${JSON.stringify(meta.source)},\n  "scrapedAt": ${JSON.stringify(meta.scrapedAt)},\n  "count": ${sorted.length},\n  "characters": [\n`,
      );
      let buffer = Buffer.alloc(0);
      for (let i = 0; i < sorted.length; i += BATCH) {
        const batch: Array<Character> = [];
        for (const [, ref] of sorted.slice(i, i + BATCH)) {
          const handle = (handles[ref.file] ??= await fs.open(this.fileAt(ref.file)));
          if (buffer.length < ref.length) {
            buffer = Buffer.alloc(ref.length * 2);
          }
          await handle.read(buffer, 0, ref.length, ref.start);
          const c = character.parse(JSON.parse(buffer.toString("utf8", 0, ref.length)));
          c.rank = ref.rank;
          c.scrapedAt ??= this.defaultScrapedAt[ref.file];
          batch.push(c);
        }
        await onBatch?.(batch);
        for (const [k, c] of batch.entries()) {
          const last = i + k === sorted.length - 1;
          await write(`    ${JSON.stringify(c)}${last ? "" : ","}\n`);
        }
      }
      await write("  ]\n}\n");
    } finally {
      stream.end();
      await once(stream, "finish");
      for (const handle of handles) {
        await handle?.close();
      }
    }
    await fs.rename(tmp, file);
    return sorted.length;
  }

  private fileAt(index: number): string {
    const file = this.files[index];
    if (file === undefined) {
      throw new Error(`No store file ${index}`);
    }
    return file;
  }

  private addFile(file: string): number {
    this.files.push(file);
    this.defaultScrapedAt.push(undefined);
    return this.files.length - 1;
  }

  private index(c: Character, file: number, start: number, length: number): void {
    const scrapedAt = c.scrapedAt ?? this.defaultScrapedAt[file];
    const day = scrapedAt?.slice(0, 10);
    let scrapedOn: string | null = null;
    if (day) {
      scrapedOn = this.days.get(day) ?? day;
      this.days.set(day, scrapedOn);
    }
    this.refs.set(c.id, {
      file,
      start,
      length,
      rank: c.rank,
      scrapedOn,
      complete: isComplete(c),
    });
  }

  private async indexOutput(out: string): Promise<void> {
    const file = this.addFile(out);
    const records = outputRecords(out, (scrapedAt) => {
      this.defaultScrapedAt[file] = scrapedAt;
    });
    for await (const { start, end, json } of records) {
      const c = character.parse(JSON.parse(json));
      if (c.id) {
        this.index(c, file, start, end - start);
      }
    }
  }

  private async indexJournal(journal: string): Promise<number> {
    let count = 0;
    for await (const { text, start, end } of scanLines(journal)) {
      if (!text.trim()) {
        continue;
      }
      try {
        this.index(character.parse(JSON.parse(text)), this.journalFile, start, end - start);
        count++;
      } catch {
        // A crash can leave the last line half-written.
      }
    }
    return count;
  }

  private async openJournal(file: string, append: boolean): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const size = append ? ((await fs.stat(file).catch(() => null))?.size ?? 0) : 0;
    this.journal = createWriteStream(file, { flags: append ? "a" : "w" });
    this.journalBytes = size;
    if (size && !(await endsWithNewline(file, size))) {
      this.journal.write("\n");
      this.journalBytes++;
    }
  }
}

async function endsWithNewline(file: string, size: number): Promise<boolean> {
  const handle = await fs.open(file, "r");
  try {
    const { buffer } = await handle.read(Buffer.alloc(1), 0, 1, size - 1);
    return buffer[0] === 10;
  } finally {
    await handle.close();
  }
}
