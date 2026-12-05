import type { ReactElement } from "react";
import { ViewTransition } from "react";

type ServerMorphProps = {
  guildId: string;
  part: "icon" | "name";
  children: ReactElement;
};

// Pairs a server's icon and name on the dashboard with the same ones on its page, so navigating
// between them morphs one into the other. Unpaired, they take part in the page's crossfade.
export function ServerMorph({ guildId, part, children }: ServerMorphProps) {
  return (
    <ViewTransition name={`server-${part}-${guildId}`} enter="none" exit="none">
      {children}
    </ViewTransition>
  );
}
