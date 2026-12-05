// Character covers from mudae.net, keyed by the character's slug (see `slug`).
export const COVERS: ReadonlyMap<string, string> = new Map(
  Object.entries(
    import.meta.glob<string>("./assets/characters/*.avif", { eager: true, import: "default" }),
  ).map(([path, url]) => [path.replaceAll(/^.*\/|\.avif$/g, ""), url]),
);

export function slug(name: string) {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z\d]+/g, "-")
    .replaceAll(/^-|-$/g, "");
}
