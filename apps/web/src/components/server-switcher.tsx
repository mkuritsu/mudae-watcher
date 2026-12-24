import type { Guild } from "@mudae-watcher/api-contract";
import { Link } from "@tanstack/react-router";
import type { KeyboardEvent } from "react";
import { useEffect, useRef } from "react";

import { GuildIcon } from "./guild-icon.tsx";
import { useServerMorph } from "./server-morph.ts";
import { usePopover } from "./use-popover.ts";

type ServerSwitcherProps = {
  guilds: ReadonlyArray<Guild>;
  guild: Guild | undefined;
};

function CurrentServer({ guild }: { guild: Guild }) {
  const iconMorph = useServerMorph(guild.id, "icon");
  const nameMorph = useServerMorph(guild.id, "name");
  return (
    <>
      <GuildIcon key={guild.iconUrl} guild={guild} size="md" ref={iconMorph} />
      <span className="switcher__name" ref={nameMorph}>
        {guild.name}
      </span>
    </>
  );
}

export function ServerSwitcher({ guilds, guild }: ServerSwitcherProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const listRef = useRef<HTMLUListElement>(null);
  const watched = guilds.filter(({ registered }) => registered);
  const unwatched = guilds.filter(({ registered }) => !registered);

  useEffect(() => {
    if (open) {
      const list = listRef.current;
      (
        list?.querySelector<HTMLElement>('[aria-current="page"]') ??
        list?.querySelector<HTMLElement>("a")
      )?.focus({ preventScroll: true });
    }
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const links = Array.from(listRef.current?.querySelectorAll<HTMLElement>("a") ?? []);
    const index = links.findIndex((link) => link.matches(":focus"));
    links.at((index + (event.key === "ArrowDown" ? 1 : -1)) % links.length)?.focus();
  }

  return (
    <div className="switcher" ref={rootRef}>
      <button
        className="switcher__trigger"
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={guild ? `${guild.name}, switch server` : "Choose a server"}
        onClick={toggle}
      >
        {guild ? (
          <CurrentServer key={guild.id} guild={guild} />
        ) : (
          <span className="switcher__name">Choose a server</span>
        )}
        <svg className="switcher__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <nav className="switcher__panel" id={panelId} aria-label="Servers" onKeyDown={onKeyDown}>
          <ul className="switcher__list" ref={listRef}>
            {watched.map((option) => (
              <li key={option.id}>
                <Link
                  className="switcher__option"
                  to="/servers/$guildId/collection"
                  params={{ guildId: option.id }}
                  aria-current={option.id === guild?.id ? "page" : undefined}
                  viewTransition
                  onClick={toggle}
                >
                  <GuildIcon guild={option} size="sm" />
                  <span>{option.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          {unwatched.length > 0 ? (
            <>
              <p className="switcher__note">Not watched yet</p>
              <ul className="switcher__list switcher__list--unwatched">
                {unwatched.map((option) => (
                  <li className="switcher__option" key={option.id}>
                    <GuildIcon guild={option} size="sm" />
                    <span>{option.name}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
