import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  AddMemberRequest,
  AddMemberResponse,
  ApiError,
  CollectionCharacter,
  GetCollectionResponse,
  GetMeResponse,
  Guild,
  ImportCatalogResponse,
  ImportedCharacter,
  ListAddableMembersResponse,
  ListGuildsResponse,
  ListMembersResponse,
  LoginError,
  Member,
  ServerMember,
  StartSyncResponse,
  Sync,
  SyncEvent,
  SyncFailure,
  User,
} from "../src/index.ts";

describe("compiled schemas", () => {
  it.each(
    Object.entries({
      AddMemberRequest,
      AddMemberResponse,
      ApiError,
      CollectionCharacter,
      GetCollectionResponse,
      GetMeResponse,
      Guild,
      ImportCatalogResponse,
      ImportedCharacter,
      ListAddableMembersResponse,
      ListGuildsResponse,
      ListMembersResponse,
      LoginError,
      Member,
      ServerMember,
      StartSyncResponse,
      Sync,
      SyncEvent,
      SyncFailure,
      User,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
