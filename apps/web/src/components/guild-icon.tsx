import type { Guild } from "@mudae-watcher/api-contract";
import { useState } from "react";

import { guildHue, guildInitials } from "../guilds.ts";

type GuildIconProps = {
  guild: Guild;
  size: "md" | "lg";
};

export function GuildIcon({ guild, size }: GuildIconProps) {
  const [broken, setBroken] = useState(false);
  const className = `guild-icon guild-icon--${size}`;

  if (guild.iconUrl && !broken) {
    return (
      <img
        className={className}
        src={guild.iconUrl}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => {
          setBroken(true);
        }}
      />
    );
  }
  return (
    <span
      className={`${className} guild-icon--placeholder guild-icon--hue-${guildHue(guild.id)}`}
      aria-hidden="true"
    >
      {guildInitials(guild.name)}
    </span>
  );
}
