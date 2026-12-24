import type { Member } from "@mudae-watcher/api-contract";

export function byCollectionSize(members: ReadonlyArray<Member>): Array<Member> {
  return members.toSorted(
    (a, b) => b.characterCount - a.characterCount || a.displayName.localeCompare(b.displayName),
  );
}

export function aroundFirst<T>(items: ReadonlyArray<T>): Array<T> {
  const before = items.filter((_, index) => index % 2 === 1);
  const after = items.filter((_, index) => index % 2 === 0);
  return [...before.toReversed(), ...after];
}

export function avatarAt(avatarUrl: string, size: 256 | 512): string {
  const url = new URL(avatarUrl);
  if (url.searchParams.has("size")) {
    url.searchParams.set("size", String(size));
  }
  return url.href;
}

export function sample<T>(items: ReadonlyArray<T>, count: number): Array<T> {
  const rest = [...items];
  const picked: Array<T> = [];
  while (picked.length < count && rest.length > 0) {
    picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
  }
  return picked;
}
