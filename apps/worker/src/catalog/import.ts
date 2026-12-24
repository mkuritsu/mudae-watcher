import { ImportedCharacter } from "@mudae-watcher/api-contract";
import { prettifyError, z } from "zod";

// New characters touch pages all over the indexes: larger batches run into the storage timeout.
export const IMPORT_BATCH_SIZE = 500;

export type NdjsonLine = {
  number: number;
  text: string;
};

export type ImportResult =
  | { status: "imported"; imported: number }
  | { status: "invalid-line"; imported: number; error: string }
  | { status: "save-failed"; imported: number; error: string };

type ParsedLine = { ok: true; character: ImportedCharacter } | { ok: false; error: string };

const withMessage = z.object({ message: z.string() });

function messageOf(error: unknown): string {
  const parsed = withMessage.safeParse(error);
  return parsed.success ? parsed.data.message : "Unknown error";
}

function withoutCarriageReturn(text: string): string {
  return text.endsWith("\r") ? text.slice(0, -1) : text;
}

export async function* ndjsonLines(
  text: ReadableStream<string>,
): AsyncGenerator<NdjsonLine, void, undefined> {
  let pending = "";
  let number = 0;
  for await (const chunk of text.values()) {
    const lines = `${pending}${chunk}`.split("\n");
    pending = lines.pop() ?? "";
    for (const text of lines) {
      number += 1;
      yield { number, text: withoutCarriageReturn(text) };
    }
  }
  if (pending !== "") {
    yield { number: number + 1, text: withoutCarriageReturn(pending) };
  }
}

function lineRange(first: number, last: number): string {
  return first === last ? `Line ${first} was` : `Lines ${first}–${last} were`;
}

function parseLine(text: string): ParsedLine {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "not valid JSON" };
  }
  const parsed = ImportedCharacter.safeParse(json);
  return parsed.success
    ? { ok: true, character: parsed.data }
    : { ok: false, error: prettifyError(parsed.error) };
}

// Stops at the first invalid line or failed save, keeping the batches saved before it.
export async function importCharacters(
  text: ReadableStream<string>,
  save: (batch: Array<ImportedCharacter>) => Promise<void>,
  batchSize = IMPORT_BATCH_SIZE,
): Promise<ImportResult> {
  let imported = 0;
  let batch: Array<ImportedCharacter> = [];
  let firstLine = 0;

  const flush = async (lastLine: number): Promise<ImportResult | undefined> => {
    try {
      await save(batch);
    } catch (error) {
      return {
        status: "save-failed",
        imported,
        error: `${lineRange(firstLine, lastLine)} not saved: ${messageOf(error)}`,
      };
    }
    imported += batch.length;
    batch = [];
    return undefined;
  };

  let lastLine = 0;
  for await (const line of ndjsonLines(text)) {
    lastLine = line.number;
    if (line.text.trim() === "") {
      continue;
    }
    const parsed = parseLine(line.text);
    if (!parsed.ok) {
      return { status: "invalid-line", imported, error: `Line ${line.number}: ${parsed.error}` };
    }
    if (batch.length === 0) {
      firstLine = line.number;
    }
    batch.push(parsed.character);
    if (batch.length === batchSize) {
      const failed = await flush(line.number);
      if (failed) {
        return failed;
      }
    }
  }
  if (batch.length > 0) {
    const failed = await flush(lastLine);
    if (failed) {
      return failed;
    }
  }
  return { status: "imported", imported };
}
