import type { Registration } from "@mudae-watcher/service-contract";
import { describe, expect, it } from "vite-plus/test";

import type { RegistrationApi } from "../src/registrations.ts";
import { planRegistrationSync, RegistrationSync } from "../src/registrations.ts";

const a = "100000000000000001";
const b = "100000000000000002";
const c = "100000000000000003";

describe("planRegistrationSync", () => {
  it("adds new guilds and removes ones the bot has left", () => {
    expect(planRegistrationSync([a, b], [b, c])).toEqual({ toAdd: [c], toRemove: [a] });
  });

  it("does nothing when already in sync", () => {
    expect(planRegistrationSync([a, b], [b, a])).toEqual({ toAdd: [], toRemove: [] });
  });
});

function registration(guildId: string): Registration {
  return { guildId, registeredAt: "2026-12-04T12:00:00.000Z" };
}

function fakeApi(initial: Array<string>) {
  const registered = new Set(initial);
  const calls: Array<string> = [];
  const api: RegistrationApi = {
    listRegistrations: async () => {
      calls.push("list");
      await Promise.resolve();
      return [...registered].map(registration);
    },
    addRegistration: async (guildId) => {
      calls.push(`add ${guildId}`);
      await Promise.resolve();
      const created = !registered.has(guildId);
      registered.add(guildId);
      return { registration: registration(guildId), created };
    },
    removeRegistration: async (guildId) => {
      calls.push(`remove ${guildId}`);
      await Promise.resolve();
      return registered.delete(guildId);
    },
  };
  return { api, registered, calls };
}

describe("RegistrationSync", () => {
  it("reconciles the worker with the current guilds", async () => {
    const { api, registered } = fakeApi([a, b]);

    const changes = await new RegistrationSync(api).sync(() => [b, c]);

    expect(changes).toEqual({ toAdd: [c], toRemove: [a] });
    expect([...registered].toSorted()).toEqual([b, c]);
  });

  it("runs events queued during a sync after it, reading guilds when the sync starts", async () => {
    const { api, registered, calls } = fakeApi([]);
    const guilds = new Set([a]);
    const sync = new RegistrationSync(api);

    const syncing = sync.sync(() => guilds);
    guilds.add(b);
    const added = sync.add(b);
    guilds.delete(a);
    const removed = sync.remove(a);
    await Promise.all([syncing, added, removed]);

    expect(calls).toEqual(["list", `add ${b}`, `add ${b}`, `remove ${a}`]);
    expect([...registered]).toEqual([b]);
  });

  it("keeps processing after a failed operation", async () => {
    const { api, registered } = fakeApi([]);
    const sync = new RegistrationSync({
      ...api,
      addRegistration: async (guildId) => {
        if (guildId === a) {
          throw new Error("worker down");
        }
        return api.addRegistration(guildId);
      },
    });

    await expect(sync.add(a)).rejects.toThrow("worker down");
    await sync.add(b);

    expect([...registered]).toEqual([b]);
  });
});
