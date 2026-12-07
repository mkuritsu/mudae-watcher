type Named = { id: string; displayName: string; username: string };

const names = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mark}/gu, "")
    .toLowerCase();
}

// Whether the display name or the username holds the text, ignoring case and accents.
export function matchesName(person: Named, find: string): boolean {
  const needle = normalize(find.trim());
  return (
    needle === "" ||
    [person.displayName, person.username].some((name) => normalize(name).includes(needle))
  );
}

// The list with the person in it once, in display name order.
export function withPerson<T extends Named>(people: ReadonlyArray<T>, person: T): Array<T> {
  return [...people.filter(({ id }) => id !== person.id), person].sort(
    (a, b) =>
      names.compare(a.displayName, b.displayName) || (a.id < b.id ? -1 : Number(a.id > b.id)),
  );
}
