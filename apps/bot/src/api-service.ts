import type {
  AddRegistrationRequest,
  AddRegistrationResponse as AddRegistrationResponseType,
  OwnedCharacter,
  RecordClaimRequest,
  Registration,
} from "@mudae-watcher/service-contract";
import {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  RecordClaimResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";

export type ApiServiceOptions = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch | undefined;
};

export type ApiService = {
  listRegistrations(): Promise<Array<Registration>>;
  addRegistration(guildId: string): Promise<AddRegistrationResponseType>;
  removeRegistration(guildId: string): Promise<boolean>;
  recordClaim(guildId: string, claim: RecordClaimRequest): Promise<OwnedCharacter>;
};

export function createApiService({
  baseUrl,
  token,
  fetch: fetchFn = fetch,
}: ApiServiceOptions): ApiService {
  async function call<T>(
    responseSchema: { parse(data: unknown): T },
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const headers = new Headers({ authorization: `Bearer ${token}` });
    if (body !== undefined) {
      headers.set("content-type", "application/json");
    }
    const response = await fetchFn(new URL(path, baseUrl), {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
    });
    const json: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const detail = ApiError.safeParse(json).data?.error ?? response.statusText;
      throw new Error(`${method} ${path} failed with ${response.status}: ${detail}`);
    }
    return responseSchema.parse(json);
  }

  return {
    async listRegistrations() {
      const { registrations } = await call(ListRegistrationsResponse, "GET", "/bot/registrations");
      return registrations;
    },
    addRegistration(guildId) {
      return call(AddRegistrationResponse, "POST", "/bot/registrations", {
        guildId,
      } satisfies AddRegistrationRequest);
    },
    async removeRegistration(guildId) {
      const { removed } = await call(
        RemoveRegistrationResponse,
        "DELETE",
        `/bot/registrations/${guildId}`,
      );
      return removed;
    },
    async recordClaim(guildId, claim) {
      const { character } = await call(
        RecordClaimResponse,
        "POST",
        `/bot/guilds/${guildId}/claims`,
        claim,
      );
      return character;
    },
  };
}
