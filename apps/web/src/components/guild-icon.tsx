import type { Guild } from "@mudae-watcher/api-contract";
import type { RefCallback } from "react";
import { useState } from "react";

import { guildHue, guildInitials } from "../guilds.ts";

type GuildIconProps = {
  guild: Guild;
  size: "sm" | "md" | "lg";
  className?: string | undefined;
  ref?: RefCallback<HTMLElement> | undefined;
};

export function GuildIcon({ guild, size, className, ref }: GuildIconProps) {
  const [broken, setBroken] = useState(false);
  const classes = `guild-icon guild-icon--${size}${className ? ` ${className}` : ""}`;

  if (guild.iconUrl && !broken) {
    return (
      <img
        ref={ref}
        className={classes}
        src={guild.iconUrl}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => {
          setBroken(true);
        }}
      />
    );
  }
  return (
    <span
      ref={ref}
      className={`${classes} guild-icon--placeholder guild-icon--hue-${guildHue(guild.id)}`}
      aria-hidden="true"
    >
      {guildInitials(guild.name)}
    </span>
  );
}
