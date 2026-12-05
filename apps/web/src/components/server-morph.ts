import { useCallback } from "react";

// Pairs a server's icon and name on the dashboard with the same ones on its page, so navigations
// with `viewTransition` morph one into the other. Set through CSSOM: the CSP blocks style attributes.
export function useServerMorph(guildId: string, part: "icon" | "name") {
  return useCallback(
    (element: HTMLElement | null) => {
      element?.style.setProperty("view-transition-name", `server-${part}-${guildId}`);
    },
    [guildId, part],
  );
}
