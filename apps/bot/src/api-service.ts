import type {
  AddRegistrationRequest,
  AddRegistrationResponse as AddRegistrationResponseType,
  OwnershipChanges as OwnershipChangesType,
  RecordClaimRequest,
  RecordClaimResponse as RecordClaimResponseType,
  RecordDivorceRequest,
  RecordGiftRequest,
  RecordHaremPageRequest,
  RecordPageGiftRequest,
  RecordRollsRequest,
  RecordTradeRequest,
  RecordTradeResponse as RecordTradeResponseType,
  Registration,
  Roll,
} from "@mudae-watcher/service-contract";
import {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  OwnershipChanges,
  RecordClaimResponse,
  RecordHaremPageResponse,
  RecordRollsResponse,
  RecordTradeResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";

import type { RetryPolicy } from "./retry.ts";
import { withRetry } from "./retry.ts";

const REQUEST_TIMEOUT_MS = 15_000;

// The bot cannot work without its registrations, so these keep trying for about two minutes.
const CRITICAL_RETRY: RetryPolicy = { attempts: 8, minDelayMs: 1000, maxDelayMs: 30_000 };
const MESSAGE_RETRY: RetryPolicy = { attempts: 4, minDelayMs: 1000, maxDelayMs: 4000 };
// Never resent: a trade applied twice swaps the characters back, and a page gift applied twice also
// gives the characters that took the given page's place.
const NO_RETRY: RetryPolicy = { attempts: 1, minDelayMs: 0, maxDelayMs: 0 };

const apiRequestErrorBrand = Symbol("ApiRequestError");

export class ApiRequestError extends Error {
  override readonly name = "ApiRequestError";
  readonly [apiRequestErrorBrand] = true;
  // Whether the same request may succeed later: the worker was unreachable, timed out or failed.
  readonly transient: boolean;

  constructor(message: string, transient: boolean, options?: ErrorOptions) {
    super(message, options);
    this.transient = transient;
  }

  static is(error: unknown): error is ApiRequestError {
    return typeof error === "object" && error !== null && apiRequestErrorBrand in error;
  }
}

export function isTransient(error: unknown): boolean {
  return ApiRequestError.is(error) && error.transient;
}

function isTransientStatus(status: number): boolean {
  return status >= 500 || status === 429 || status === 408;
}

export type ApiServiceOptions = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch | undefined;
  sleep?: ((ms: number) => Promise<void>) | undefined;
};

export type ApiService = {
  listRegistrations(): Promise<Array<Registration>>;
  addRegistration(guildId: string): Promise<AddRegistrationResponseType>;
  removeRegistration(guildId: string): Promise<boolean>;
  recordClaim(guildId: string, claim: RecordClaimRequest): Promise<RecordClaimResponseType>;
  recordDivorce(guildId: string, divorce: RecordDivorceRequest): Promise<OwnershipChangesType>;
  recordGift(guildId: string, gift: RecordGiftRequest): Promise<OwnershipChangesType>;
  recordPageGift(guildId: string, gift: RecordPageGiftRequest): Promise<OwnershipChangesType>;
  recordTrade(guildId: string, trade: RecordTradeRequest): Promise<RecordTradeResponseType>;
  recordRolls(guildId: string, rolls: Array<Roll>): Promise<number>;
  // False once the sync stopped listening.
  recordHaremPage(syncId: string, page: RecordHaremPageRequest): Promise<boolean>;
};

export function createApiService({
  baseUrl,
  token,
  fetch: fetchFn = fetch,
  sleep,
}: ApiServiceOptions): ApiService {
  async function send<T>(
    responseSchema: { parse(data: unknown): T },
    method: string,
    path: string,
    body: unknown,
  ): Promise<T> {
    const headers = new Headers({ authorization: `Bearer ${token}` });
    if (body !== undefined) {
      headers.set("content-type", "application/json");
    }
    let response: Response;
    try {
      response = await fetchFn(new URL(path, baseUrl), {
        method,
        headers,
        body: body === undefined ? null : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error: unknown) {
      throw new ApiRequestError(`${method} ${path} could not reach the worker`, true, {
        cause: error,
      });
    }
    const json: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const detail = ApiError.safeParse(json).data?.error ?? response.statusText;
      throw new ApiRequestError(
        `${method} ${path} failed with ${response.status}: ${detail}`,
        isTransientStatus(response.status),
      );
    }
    return responseSchema.parse(json);
  }

  function call<T>(
    policy: RetryPolicy,
    responseSchema: { parse(data: unknown): T },
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    return withRetry(() => send(responseSchema, method, path, body), {
      ...policy,
      shouldRetry: isTransient,
      onRetry: (error, delayMs) => {
        console.warn(`[api] ${method} ${path} failed, retrying in ${delayMs}ms`, error);
      },
      sleep,
    });
  }

  return {
    async listRegistrations() {
      const { registrations } = await call(
        CRITICAL_RETRY,
        ListRegistrationsResponse,
        "GET",
        "/api/bot/registrations",
      );
      return registrations;
    },
    addRegistration(guildId) {
      return call(CRITICAL_RETRY, AddRegistrationResponse, "POST", "/api/bot/registrations", {
        guildId,
      } satisfies AddRegistrationRequest);
    },
    async removeRegistration(guildId) {
      const { removed } = await call(
        CRITICAL_RETRY,
        RemoveRegistrationResponse,
        "DELETE",
        `/api/bot/registrations/${guildId}`,
      );
      return removed;
    },
    recordClaim(guildId, claim) {
      return call(
        MESSAGE_RETRY,
        RecordClaimResponse,
        "POST",
        `/api/bot/guilds/${guildId}/claims`,
        claim,
      );
    },
    recordDivorce(guildId, divorce) {
      return call(
        MESSAGE_RETRY,
        OwnershipChanges,
        "POST",
        `/api/bot/guilds/${guildId}/divorces`,
        divorce,
      );
    },
    recordGift(guildId, gift) {
      return call(
        MESSAGE_RETRY,
        OwnershipChanges,
        "POST",
        `/api/bot/guilds/${guildId}/gifts`,
        gift,
      );
    },
    recordPageGift(guildId, gift) {
      return call(
        NO_RETRY,
        OwnershipChanges,
        "POST",
        `/api/bot/guilds/${guildId}/page-gifts`,
        gift,
      );
    },
    recordTrade(guildId, trade) {
      return call(
        NO_RETRY,
        RecordTradeResponse,
        "POST",
        `/api/bot/guilds/${guildId}/trades`,
        trade,
      );
    },
    async recordRolls(guildId, rolls) {
      const { recorded } = await call(
        MESSAGE_RETRY,
        RecordRollsResponse,
        "POST",
        `/api/bot/guilds/${guildId}/rolls`,
        { rolls } satisfies RecordRollsRequest,
      );
      return recorded;
    },
    async recordHaremPage(syncId, page) {
      const { accepted } = await call(
        MESSAGE_RETRY,
        RecordHaremPageResponse,
        "POST",
        `/api/bot/syncs/${encodeURIComponent(syncId)}/pages`,
        page,
      );
      return accepted;
    },
  };
}
