import { z } from "zod";

import { ServerMember } from "./members.ts";

export const LOG_KINDS = ["roll", "claim", "gift", "trade", "divorce"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export const MAX_LOG_SEARCH_LENGTH = 100;

export const ListLogsQuery = z.compile(
  z.object({
    kind: z.enum(LOG_KINDS).optional(),
    search: z.string().trim().max(MAX_LOG_SEARCH_LENGTH).optional(),
    before: z.coerce.number().int().min(1).optional(),
  }),
);
export type ListLogsQuery = z.infer<typeof ListLogsQuery>;

export const LogCharacter = z.compile(
  z.object({
    id: z.string(),
    name: z.string().nullable(),
    series: z.string().nullable(),
    imageUrl: z.url().nullable(),
    kakera: z.int().min(0).nullable(),
  }),
);
export type LogCharacter = z.infer<typeof LogCharacter>;

export const LogEntry = z.compile(
  z.object({
    id: z.string(),
    kind: z.enum(LOG_KINDS),
    at: z.iso.datetime(),
    user: ServerMember.nullable(),
    target: ServerMember.nullable(),
    characters: z.array(LogCharacter),
    received: z.array(LogCharacter),
  }),
);
export type LogEntry = z.infer<typeof LogEntry>;

export const ListLogsResponse = z.compile(
  z.object({ entries: z.array(LogEntry), next: z.int().nullable() }),
);
export type ListLogsResponse = z.infer<typeof ListLogsResponse>;

export const LogEvent = z.compile(
  z.object({ type: z.literal("entries"), entries: z.array(LogEntry) }),
);
export type LogEvent = z.infer<typeof LogEvent>;
