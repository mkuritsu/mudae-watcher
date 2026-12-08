import type { ImportedCharacter } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { importCharacters, ndjsonLines } from "../../src/catalog/import.ts";

function textStream(chunks: ReadonlyArray<string>): ReadableStream<string> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function character(characterId: string): ImportedCharacter {
  return {
    characterId,
    name: "Rem",
    uniqueName: `Rem ${characterId}`,
    series: "Re:Zero",
    imageUrl: `https://mudae.net/uploads/${characterId}/a.png`,
  };
}

function ndjson(characters: ReadonlyArray<ImportedCharacter>): string {
  return characters.map((entry) => `${JSON.stringify(entry)}\n`).join("");
}

async function collect(stream: ReadableStream<string>) {
  const lines = [];
  for await (const line of ndjsonLines(stream)) {
    lines.push(line);
  }
  return lines;
}

function recorder() {
  const batches: Array<Array<string>> = [];
  const save = (batch: Array<ImportedCharacter>) => {
    batches.push(batch.map(({ characterId }) => characterId));
    return Promise.resolve();
  };
  return { batches, save };
}

function failingSave() {
  return Promise.reject(new Error("UNIQUE constraint failed"));
}

describe("ndjsonLines", () => {
  it("joins lines split across chunks", async () => {
    expect(await collect(textStream(['{"a"', ':1}\n{"b":', "2}\n"]))).toEqual([
      { number: 1, text: '{"a":1}' },
      { number: 2, text: '{"b":2}' },
    ]);
  });

  it("reads a last line without a newline and drops carriage returns", async () => {
    expect(await collect(textStream(["one\r\ntwo"]))).toEqual([
      { number: 1, text: "one" },
      { number: 2, text: "two" },
    ]);
  });

  it("counts blank lines", async () => {
    expect(await collect(textStream(["a\n\nb\n"]))).toEqual([
      { number: 1, text: "a" },
      { number: 2, text: "" },
      { number: 3, text: "b" },
    ]);
  });

  it("reads characters whose bytes were split between chunks", async () => {
    const bytes = new TextEncoder().encode("ゼロツー\n");
    const decoded = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 4));
        controller.enqueue(bytes.slice(4));
        controller.close();
      },
    }).pipeThrough(new TextDecoderStream());

    expect(await collect(decoded)).toEqual([{ number: 1, text: "ゼロツー" }]);
  });
});

describe("importCharacters", () => {
  it("saves the characters in batches", async () => {
    const { batches, save } = recorder();
    const characters = ["1", "2", "3", "4", "5"].map(character);

    const result = await importCharacters(textStream([ndjson(characters)]), save, 2);

    expect(result).toEqual({ status: "imported", imported: 5 });
    expect(batches).toEqual([["1", "2"], ["3", "4"], ["5"]]);
  });

  it("skips blank lines", async () => {
    const { batches, save } = recorder();

    const result = await importCharacters(
      textStream([`\n${ndjson([character("1")])}\n\n${ndjson([character("2")])}`]),
      save,
    );

    expect(result).toEqual({ status: "imported", imported: 2 });
    expect(batches).toEqual([["1", "2"]]);
  });

  it("imports nothing from an empty body", async () => {
    const { batches, save } = recorder();

    expect(await importCharacters(textStream([]), save)).toEqual({
      status: "imported",
      imported: 0,
    });
    expect(batches).toEqual([]);
  });

  it("stops at a line that is not JSON, keeping the batches before it", async () => {
    const { batches, save } = recorder();
    const text = `${ndjson(["1", "2", "3"].map(character))}{"characterId":\n${ndjson([character("4")])}`;

    const result = await importCharacters(textStream([text]), save, 2);

    expect(result).toEqual({
      status: "invalid-line",
      imported: 2,
      error: "Line 4: not valid JSON",
    });
    expect(batches).toEqual([["1", "2"]]);
  });

  it("stops at a character the schema rejects", async () => {
    const { batches, save } = recorder();
    const text = ndjson([character("1"), { ...character("2"), uniqueName: "" }]);

    const result = await importCharacters(textStream([text]), save);

    expect(result.status).toBe("invalid-line");
    expect(result.imported).toBe(0);
    expect(result.status === "invalid-line" && result.error).toMatch(/^Line 2: .*uniqueName/s);
    expect(batches).toEqual([]);
  });

  it("names the one line of a batch that could not be saved", async () => {
    expect(await importCharacters(textStream([ndjson([character("1")])]), failingSave)).toEqual({
      status: "save-failed",
      imported: 0,
      error: "Line 1 was not saved: UNIQUE constraint failed",
    });
  });

  it("reports the lines of a batch that could not be saved", async () => {
    let saves = 0;
    const save = () => {
      saves += 1;
      return saves === 2
        ? Promise.reject(new Error("UNIQUE constraint failed: characters.unique_name"))
        : Promise.resolve();
    };
    const characters = ["1", "2", "3", "4", "5"].map(character);

    const result = await importCharacters(textStream([ndjson(characters)]), save, 2);

    expect(result).toEqual({
      status: "save-failed",
      imported: 2,
      error: "Lines 3–4 were not saved: UNIQUE constraint failed: characters.unique_name",
    });
  });
});
