import { useEffect, useState } from "react";

const visited = new Set<string>();

// Entrances play on the first visit of a page in a page load only.
export function useFirstVisit(page: string) {
  const [firstVisit] = useState(() => !visited.has(page));
  useEffect(() => {
    visited.add(page);
  }, [page]);
  return firstVisit;
}
