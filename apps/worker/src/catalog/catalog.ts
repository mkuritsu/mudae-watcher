import type {
  BrowseCatalogQuery,
  BrowseCatalogResponse,
  CatalogSeries,
  Gender,
} from "@mudae-watcher/api-contract";
import { GENDERS } from "@mudae-watcher/api-contract";
import { isPrefixOnly, searchCharacters } from "@mudae-watcher/character-search";
import { DurableObject } from "cloudflare:workers";

import { migrate } from "../migrations.ts";
import {
  containsPattern,
  phraseQuery,
  prefixPattern,
  searchSeries,
  trigramQuery,
} from "./browse.ts";
import { Recent } from "./recent.ts";

export type CatalogCharacter = {
  characterId: string;
  name: string;
  uniqueName: string;
  series: string;
  gender: Gender | null;
  imageUrl: string;
};

export type CatalogCounts = Omit<BrowseCatalogResponse, "characters">;

export type CatalogPage = CatalogCounts & { characters: Array<CatalogCharacter> };

export type SeriesPage = { series: Array<CatalogSeries>; total: number };

export type CatalogBrowse = Omit<BrowseCatalogQuery, "claimed" | "mine">;

type Scope = Pick<CatalogBrowse, "series" | "hideGender">;

export type CharacterFilter = { ids: ReadonlyArray<string>; keep: "only" | "others" };

export type SortValues = ReadonlyMap<string, number>;

const NO_VALUES: SortValues = new Map();

const EVERYTHING: Scope = { series: [], hideGender: [] };

type GenderCount = { gender: Gender | null; count: number };

type GenderCounts = ReadonlyMap<Gender | null, number>;

type Conditions = { sql: Array<string>; bindings: Array<string> };

type Candidate = Pick<CharacterRow, "character_id" | "name" | "series" | "gender">;

type CharacterRow = {
  character_id: string;
  name: string;
  unique_name: string;
  series: string;
  gender: Gender | null;
  image_url: string;
};

const MAX_CANDIDATES = 10_000;
const MAX_WORD_MATCHES = 100_000;
const MAX_SERIES_LISTED = 50;
const MAX_RECENT_SEARCHES = 10;
const MAX_RECENT_TOTALS = 200;

const COUNTS_KEY = "genderCounts";

const COLUMNS = "character_id, name, unique_name, series, gender, image_url";

// Append only (see `migrate`).
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE characters (
    character_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unique_name TEXT NOT NULL COLLATE NOCASE,
    series TEXT NOT NULL,
    image_url TEXT NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX characters_unique_name ON characters (unique_name);
  `,
  `
  CREATE INDEX characters_name ON characters (name COLLATE NOCASE, character_id);
  CREATE INDEX characters_series
    ON characters (series COLLATE NOCASE, name COLLATE NOCASE, character_id);
  CREATE VIRTUAL TABLE character_search USING fts5 (
    name, series, content = 'characters', tokenize = 'trigram remove_diacritics 1'
  );
  INSERT INTO character_search (character_search) VALUES ('rebuild');
  CREATE TRIGGER characters_search_insert AFTER INSERT ON characters BEGIN
    INSERT INTO character_search (rowid, name, series) VALUES (new.rowid, new.name, new.series);
  END;
  CREATE TRIGGER characters_search_update AFTER UPDATE OF name, series ON characters
  WHEN old.name IS NOT new.name OR old.series IS NOT new.series BEGIN
    INSERT INTO character_search (character_search, rowid, name, series)
      VALUES ('delete', old.rowid, old.name, old.series);
    INSERT INTO character_search (rowid, name, series) VALUES (new.rowid, new.name, new.series);
  END;
  CREATE TRIGGER characters_search_delete AFTER DELETE ON characters BEGIN
    INSERT INTO character_search (character_search, rowid, name, series)
      VALUES ('delete', old.rowid, old.name, old.series);
  END;
  `,
  // Null until the character is imported again.
  `
  ALTER TABLE characters ADD COLUMN gender TEXT;
  `,
];

function toCharacter(row: CharacterRow): CatalogCharacter {
  return {
    characterId: row.character_id,
    name: row.name,
    uniqueName: row.unique_name,
    series: row.series,
    gender: row.gender,
    imageUrl: row.image_url,
  };
}

const names = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function sortByValue(
  candidates: ReadonlyArray<Candidate>,
  order: BrowseCatalogQuery["order"],
  values: SortValues,
): Array<Candidate> {
  const direction = order === "asc" ? 1 : -1;
  return candidates.toSorted((a, b) => {
    const valueA = values.get(a.character_id);
    const valueB = values.get(b.character_id);
    return (
      Number(valueA === undefined) - Number(valueB === undefined) ||
      direction * ((valueA ?? 0) - (valueB ?? 0)) ||
      names.compare(a.name, b.name)
    );
  });
}

function sortCandidates(
  candidates: ReadonlyArray<Candidate>,
  sort: NonNullable<BrowseCatalogQuery["sort"]>,
  order: BrowseCatalogQuery["order"],
  values: SortValues,
): Array<Candidate> {
  if (sort === "kakera" || sort === "owner") {
    return sortByValue(candidates, order, values);
  }
  const direction = order === "asc" ? 1 : -1;
  const then = sort === "name" ? "series" : "name";
  return candidates.toSorted(
    (a, b) => direction * (names.compare(a[sort], b[sort]) || names.compare(a[then], b[then])),
  );
}

function conditionsFor(
  { series, hideGender }: Scope,
  filter: CharacterFilter | undefined,
): Conditions {
  const conditions: Conditions = { sql: [], bindings: [] };
  if (series.length > 0) {
    conditions.sql.push("characters.series COLLATE NOCASE IN (SELECT value FROM json_each(?))");
    conditions.bindings.push(JSON.stringify(series));
  }
  if (hideGender.length > 0) {
    conditions.sql.push("characters.gender NOT IN (SELECT value FROM json_each(?))");
    conditions.bindings.push(JSON.stringify(hideGender));
  }
  if (filter) {
    const operator = filter.keep === "only" ? "IN" : "NOT IN";
    conditions.sql.push(`characters.character_id ${operator} (SELECT value FROM json_each(?))`);
    conditions.bindings.push(JSON.stringify(filter.ids));
  }
  return conditions;
}

function both(a: Conditions, b: Conditions): Conditions {
  return { sql: [...a.sql, ...b.sql], bindings: [...a.bindings, ...b.bindings] };
}

function whereAll(sql: ReadonlyArray<string>): string {
  return sql.length > 0 ? `WHERE ${sql.join(" AND ")}` : "";
}

function countByGender(candidates: ReadonlyArray<Candidate>): GenderCounts {
  const counts = new Map<Gender | null, number>();
  for (const { gender } of candidates) {
    counts.set(gender, (counts.get(gender) ?? 0) + 1);
  }
  return counts;
}

function sum(counts: GenderCounts): number {
  return [...counts.values()].reduce((total, count) => total + count, 0);
}

function summarize(totals: GenderCounts, claimed: GenderCounts): CatalogCounts {
  return {
    total: sum(totals),
    claimed: sum(claimed),
    genders: GENDERS.map((gender) => ({
      gender,
      total: totals.get(gender) ?? 0,
      claimed: claimed.get(gender) ?? 0,
    })),
  };
}

export class Catalog extends DurableObject<Env> {
  private seriesCounts: ReadonlyArray<CatalogSeries> | null = null;
  private readonly searches = new Recent<ReadonlyArray<Candidate>>(MAX_RECENT_SEARCHES);
  private readonly seriesTotals = new Recent<GenderCounts>(MAX_RECENT_TOTALS);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => Promise.try(() => migrate(ctx.storage, MIGRATIONS)));
  }

  getCharacter(characterId: string): CatalogCharacter | undefined {
    const row = this.ctx.storage.sql
      .exec<CharacterRow>(`SELECT ${COLUMNS} FROM characters WHERE character_id = ?`, characterId)
      .toArray()[0];
    return row && toCharacter(row);
  }

  getCharacters(characterIds: ReadonlyArray<string>): Array<CatalogCharacter> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${COLUMNS} FROM characters
         WHERE character_id IN (SELECT value FROM json_each(?))`,
        JSON.stringify(characterIds),
      )
      .toArray()
      .map(toCharacter);
  }

  countCharacters(): number {
    return sum(this.countGenders([]));
  }

  browse(
    query: CatalogBrowse,
    filter?: CharacterFilter,
    values: SortValues = NO_VALUES,
    claimedIds: ReadonlyArray<string> = [],
  ): CatalogPage {
    return query.search === ""
      ? this.listPage(query, filter, values, claimedIds)
      : this.searchPage(query, filter, values, claimedIds);
  }

  findIdsByWords(words: ReadonlyArray<string>): Array<Array<string>> {
    return words.map((word) => this.findIdsByWord(word));
  }

  findSeries(search: string): SeriesPage {
    this.seriesCounts ??= this.ctx.storage.sql
      .exec<CatalogSeries>(
        `SELECT series, COUNT(*) AS count FROM characters
         GROUP BY series COLLATE NOCASE
         ORDER BY count DESC, series COLLATE NOCASE`,
      )
      .toArray();
    const found = searchSeries(this.seriesCounts, search);
    return { series: found.slice(0, MAX_SERIES_LISTED), total: found.length };
  }

  upsertCharacters(characters: ReadonlyArray<CatalogCharacter>): void {
    this.seriesCounts = null;
    this.searches.clear();
    this.seriesTotals.clear();
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.kv.delete(COUNTS_KEY);
      for (const character of characters) {
        // The upsert rewrites every index of a changed row, so save the unindexed columns first.
        this.ctx.storage.sql.exec(
          `UPDATE characters SET gender = ?1, image_url = ?2
           WHERE character_id = ?3 AND (gender IS NOT ?1 OR image_url IS NOT ?2)`,
          character.gender,
          character.imageUrl,
          character.characterId,
        );
        this.ctx.storage.sql.exec(
          `INSERT INTO characters (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (character_id) DO UPDATE SET
             name = excluded.name,
             unique_name = excluded.unique_name,
             series = excluded.series,
             gender = excluded.gender,
             image_url = excluded.image_url
           WHERE name IS NOT excluded.name
             OR unique_name IS NOT excluded.unique_name COLLATE BINARY
             OR series IS NOT excluded.series
             OR gender IS NOT excluded.gender
             OR image_url IS NOT excluded.image_url`,
          character.characterId,
          character.name,
          character.uniqueName,
          character.series,
          character.gender,
          character.imageUrl,
        );
      }
    });
  }

  findByUniqueNames(uniqueNames: ReadonlyArray<string>): Array<CatalogCharacter> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${COLUMNS} FROM characters
         WHERE unique_name IN (SELECT value FROM json_each(?))`,
        JSON.stringify(uniqueNames),
      )
      .toArray()
      .map(toCharacter);
  }

  private listPage(
    { sort, order, page, pageSize, ...scope }: CatalogBrowse,
    filter: CharacterFilter | undefined,
    values: SortValues,
    claimedIds: ReadonlyArray<string>,
  ): CatalogPage {
    const conditions = conditionsFor(scope, filter);
    const counts = summarize(
      this.countMatching(scope, filter),
      this.countRows(
        both(conditions, conditionsFor(EVERYTHING, { ids: claimedIds, keep: "only" })),
      ),
    );
    const start = (page - 1) * pageSize;
    if (sort === "kakera" || sort === "owner") {
      return {
        characters: this.listByValue(conditions, values, order, start, pageSize),
        ...counts,
      };
    }
    const direction = order === "asc" ? "ASC" : "DESC";
    const columns =
      sort === "series"
        ? ["series COLLATE NOCASE", "name COLLATE NOCASE", "character_id"]
        : ["name COLLATE NOCASE", "character_id"];
    const orderBy = columns.map((column) => `${column} ${direction}`).join(", ");
    return { characters: this.listRows(conditions, orderBy, start, pageSize), ...counts };
  }

  private listByValue(
    conditions: Conditions,
    values: SortValues,
    order: CatalogBrowse["order"],
    start: number,
    count: number,
  ): Array<CatalogCharacter> {
    const ids = [...values.keys()];
    const { sql, bindings } = both(conditions, conditionsFor(EVERYTHING, { ids, keep: "only" }));
    const valued = this.ctx.storage.sql
      .exec<Candidate>(
        `SELECT character_id, name, series, gender FROM characters ${whereAll(sql)}`,
        ...bindings,
      )
      .toArray();
    const first = this.inOrder(sortByValue(valued, order, values).slice(start, start + count));
    const rest = this.listRows(
      both(conditions, conditionsFor(EVERYTHING, { ids, keep: "others" })),
      "name COLLATE NOCASE, character_id",
      Math.max(0, start - valued.length),
      count - first.length,
    );
    return [...first, ...rest];
  }

  private countGenders(hidden: ReadonlyArray<Gender>): GenderCounts {
    let counts = this.ctx.storage.kv.get<Array<GenderCount>>(COUNTS_KEY);
    if (counts === undefined) {
      counts = this.ctx.storage.sql
        .exec<GenderCount>("SELECT gender, COUNT(*) AS count FROM characters GROUP BY gender")
        .toArray();
      this.ctx.storage.kv.put(COUNTS_KEY, counts);
    }
    return new Map(
      counts
        .filter(
          ({ gender }) => hidden.length === 0 || (gender !== null && !hidden.includes(gender)),
        )
        .map(({ gender, count }) => [gender, count]),
    );
  }

  private countMatching(scope: Scope, filter: CharacterFilter | undefined): GenderCounts {
    if (filter?.keep === "others") {
      const left = this.countMatching(scope, { ...filter, keep: "only" });
      return new Map(
        [...this.countMatching(scope, undefined)].map(([gender, count]) => [
          gender,
          count - (left.get(gender) ?? 0),
        ]),
      );
    }
    if (filter) {
      return this.countRows(conditionsFor(scope, filter));
    }
    const { series, hideGender } = scope;
    return series.length === 0
      ? this.countGenders(hideGender)
      : this.seriesTotals.getOrCompute(JSON.stringify([series, hideGender]), () =>
          this.countRows(conditionsFor(scope, undefined)),
        );
  }

  private countRows({ sql, bindings }: Conditions): GenderCounts {
    const counts = this.ctx.storage.sql
      .exec<GenderCount>(
        `SELECT gender, COUNT(*) AS count FROM characters ${whereAll(sql)} GROUP BY gender`,
        ...bindings,
      )
      .toArray();
    return new Map(counts.map(({ gender, count }) => [gender, count]));
  }

  private listRows(
    { sql, bindings }: Conditions,
    orderBy: string,
    start: number,
    count: number,
  ): Array<CatalogCharacter> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${COLUMNS} FROM characters ${whereAll(sql)}
         ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        ...bindings,
        count,
        start,
      )
      .toArray()
      .map(toCharacter);
  }

  private inOrder(candidates: ReadonlyArray<Candidate>): Array<CatalogCharacter> {
    const ids = candidates.map((candidate) => candidate.character_id);
    const byId = new Map(
      this.getCharacters(ids).map((character) => [character.characterId, character]),
    );
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private searchPage(
    { search, sort, order, page, pageSize, ...scope }: CatalogBrowse,
    filter: CharacterFilter | undefined,
    values: SortValues,
    claimedIds: ReadonlyArray<string>,
  ): CatalogPage {
    const find = () =>
      searchCharacters(this.findCandidates(search, conditionsFor(scope, filter)), search);
    const matches = filter
      ? find()
      : this.searches.getOrCompute(JSON.stringify([search, scope.series, scope.hideGender]), find);
    const sorted = sort ? sortCandidates(matches, sort, order, values) : matches;
    const start = (page - 1) * pageSize;
    const claimed = new Set(claimedIds);
    return {
      characters: this.inOrder(sorted.slice(start, start + pageSize)),
      ...summarize(
        countByGender(matches),
        countByGender(matches.filter((match) => claimed.has(match.character_id))),
      ),
    };
  }

  private findIdsByWord(word: string): Array<string> {
    const rows = isPrefixOnly(word)
      ? this.ctx.storage.sql.exec<Pick<CharacterRow, "character_id">>(
          `SELECT character_id FROM characters
           WHERE name LIKE ?1 ESCAPE '\\' OR series LIKE ?1 ESCAPE '\\' LIMIT ?2`,
          prefixPattern(word),
          MAX_WORD_MATCHES,
        )
      : this.ctx.storage.sql.exec<Pick<CharacterRow, "character_id">>(
          `SELECT characters.character_id
           FROM character_search JOIN characters ON characters.rowid = character_search.rowid
           WHERE character_search MATCH ? LIMIT ?`,
          phraseQuery(word),
          MAX_WORD_MATCHES,
        );
    return rows.toArray().map((row) => row.character_id);
  }

  private findCandidates(search: string, { sql, bindings }: Conditions): Array<Candidate> {
    const and = sql.map((condition) => `AND ${condition}`).join(" ");
    const trigrams = trigramQuery(search);
    if (trigrams === null) {
      const pattern = containsPattern(search);
      return this.ctx.storage.sql
        .exec<Candidate>(
          `SELECT character_id, name, series, gender FROM characters
           WHERE (name LIKE ? ESCAPE '\\' OR series LIKE ? ESCAPE '\\') ${and}
           ORDER BY LENGTH(name) LIMIT ?`,
          pattern,
          pattern,
          ...bindings,
          MAX_CANDIDATES,
        )
        .toArray();
    }
    return this.ctx.storage.sql
      .exec<Candidate>(
        `SELECT characters.character_id, characters.name, characters.series, characters.gender
         FROM character_search JOIN characters ON characters.rowid = character_search.rowid
         WHERE character_search MATCH ? ${and}
         ORDER BY character_search.rank LIMIT ?`,
        trigrams,
        ...bindings,
        MAX_CANDIDATES,
      )
      .toArray();
  }
}

export function catalog(env: Env) {
  return env.CATALOG.getByName("global");
}
