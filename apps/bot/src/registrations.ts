import type { ApiService } from "./api-service.ts";

export type RegistrationApi = Pick<
  ApiService,
  "listRegistrations" | "addRegistration" | "removeRegistration"
>;

export type RegistrationChanges = {
  toAdd: Array<string>;
  toRemove: Array<string>;
};

export function planRegistrationSync(
  registered: Iterable<string>,
  current: Iterable<string>,
): RegistrationChanges {
  const registeredIds = new Set(registered);
  const currentIds = new Set(current);
  return {
    toAdd: [...currentIds].filter((id) => !registeredIds.has(id)),
    toRemove: [...registeredIds].filter((id) => !currentIds.has(id)),
  };
}

export class RegistrationSync {
  private queue: Promise<void> = Promise.resolve();
  private readonly api: RegistrationApi;

  constructor(api: RegistrationApi) {
    this.api = api;
  }

  sync(currentGuildIds: () => Iterable<string>): Promise<RegistrationChanges> {
    return this.enqueue(async () => {
      const registered = await this.api.listRegistrations();
      const changes = planRegistrationSync(
        registered.map((registration) => registration.guildId),
        currentGuildIds(),
      );
      await Promise.all([
        ...changes.toAdd.map((guildId) => this.api.addRegistration(guildId)),
        ...changes.toRemove.map((guildId) => this.api.removeRegistration(guildId)),
      ]);
      return changes;
    });
  }

  add(guildId: string): Promise<void> {
    return this.enqueue(async () => {
      await this.api.addRegistration(guildId);
    });
  }

  remove(guildId: string): Promise<void> {
    return this.enqueue(async () => {
      await this.api.removeRegistration(guildId);
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
