import type { LogCharacter, LogEntry, ServerMember } from "@mudae-watcher/api-contract";
import type { ReactNode } from "react";
import { Fragment, memo, useId, useLayoutEffect, useRef, useState } from "react";

import { formatKakera } from "../collection/kakera.ts";
import { KakeraIcon } from "../landing/mudae-icons.tsx";

const MAX_NAMES = 3;
const UNKNOWN_CHARACTER = "a character missing from the catalog";

const timeFormat = new Intl.DateTimeFormat("en", { timeStyle: "medium", hourCycle: "h23" });
const fullFormat = new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "medium" });

type LogLineProps = {
  entry: LogEntry;
  onToggle: (line: HTMLElement) => void;
};

export const LogLine = memo(function LogLine({ entry, onToggle }: LogLineProps) {
  const [open, setOpen] = useState(false);
  const toggled = useRef(false);
  const lineRef = useRef<HTMLLIElement>(null);
  const detailsId = useId();

  useLayoutEffect(() => {
    if (toggled.current && lineRef.current) {
      toggled.current = false;
      onToggle(lineRef.current);
    }
  }, [open, onToggle]);

  return (
    <li className="log-line" data-kind={entry.kind} data-open={open ? "" : undefined} ref={lineRef}>
      <button
        className="log-line__summary"
        type="button"
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        onClick={() => {
          toggled.current = true;
          setOpen(!open);
        }}
      >
        <svg className="log-line__arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m9 6 6 6-6 6" />
        </svg>
        <time className="log-line__time" dateTime={entry.at}>
          {timeFormat.format(Date.parse(entry.at))}
        </time>
        <span className="log-line__kind" aria-hidden="true">
          {entry.kind}
        </span>
        <span className="log-line__text">
          <Summary entry={entry} />
        </span>
      </button>
      {open ? <Details id={detailsId} entry={entry} /> : null}
    </li>
  );
});

function Summary({ entry }: { entry: LogEntry }): ReactNode {
  const { kind, user, target, characters, received } = entry;
  const who = <Member member={user} fallback="Someone" />;
  const names = <Names characters={characters} />;
  const receiver = <Member member={target} fallback="someone" />;
  switch (kind) {
    case "roll":
      return (
        <>
          {who} rolled {names}
          <Value characters={characters} />
        </>
      );
    case "claim":
      return (
        <>
          {who} claimed {names}
          <Value characters={characters} />
        </>
      );
    case "divorce":
      return (
        <>
          {who} divorced {names}
        </>
      );
    case "gift":
      return (
        <>
          {who} gave {names} to {receiver}
        </>
      );
    case "trade":
      return (
        <>
          {who} traded {names} to {receiver}
          {received.length > 0 ? (
            <>
              {" "}
              for <Names characters={received} />
            </>
          ) : null}
        </>
      );
  }
}

function Name({ children }: { children: ReactNode }) {
  return <span className="log-line__name">{children}</span>;
}

function Member({ member, fallback }: { member: ServerMember | null; fallback: string }) {
  return (
    <Name>
      {member ? (
        <img
          className="log-line__avatar"
          src={member.avatarUrl}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : null}
      {member?.displayName ?? fallback}
    </Name>
  );
}

function CharacterName({ name, imageUrl }: Pick<LogCharacter, "name" | "imageUrl">) {
  return name === null ? (
    UNKNOWN_CHARACTER
  ) : (
    <Name>
      {imageUrl ? (
        <img
          className="log-line__cover"
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      ) : null}
      {name}
    </Name>
  );
}

function Value({ characters: [character] }: Pick<LogEntry, "characters">) {
  const kakera = character?.kakera ?? null;
  return kakera === null ? null : (
    <span className="log-line__kakera">
      {" "}
      <KakeraIcon />
      {formatKakera(kakera)}
      <span className="visually-hidden"> kakera</span>
    </span>
  );
}

function Names({ characters }: { characters: ReadonlyArray<LogCharacter> }) {
  const shown = characters.slice(0, MAX_NAMES);
  const hidden = characters.length - shown.length;
  return (
    <>
      {shown.map(({ id, name, imageUrl }, index) => (
        <Fragment key={id}>
          {separator(index, characters.length)}
          <CharacterName name={name} imageUrl={imageUrl} />
        </Fragment>
      ))}
      {hidden > 0 ? ` and ${hidden} more` : null}
    </>
  );
}

function separator(index: number, count: number): string {
  if (index === 0) {
    return "";
  }
  return index === count - 1 ? " and " : ", ";
}

const VERBS = {
  roll: "rolled",
  claim: "claimed",
  divorce: "divorced",
  gift: "gave",
  trade: "gave",
} as const satisfies Record<LogEntry["kind"], string>;

function Details({ id, entry }: { id: string; entry: LogEntry }) {
  const { kind, user, target, characters, received } = entry;
  const exchanged = kind === "gift" || kind === "trade";
  return (
    <div className="log-details" id={id}>
      <Side
        giver={user}
        verb={VERBS[kind]}
        receiver={exchanged ? { member: target } : null}
        characters={characters}
      />
      {received.length > 0 ? (
        <Side giver={target} verb={VERBS[kind]} receiver={{ member: user }} characters={received} />
      ) : null}
      <time className="log-details__date" dateTime={entry.at}>
        {fullFormat.format(Date.parse(entry.at))}
      </time>
    </div>
  );
}

type SideProps = {
  giver: ServerMember | null;
  verb: string;
  receiver: { member: ServerMember | null } | null;
  characters: ReadonlyArray<LogCharacter>;
};

function Side({ giver, verb, receiver, characters }: SideProps) {
  return (
    <div className="log-details__side">
      <p className="log-details__heading">
        <Person member={giver} /> {verb}
        {receiver ? (
          <>
            {" "}
            to <Person member={receiver.member} />
          </>
        ) : null}
      </p>
      <ul className="log-details__characters">
        {characters.map((character) => (
          <Character key={character.id} character={character} />
        ))}
      </ul>
    </div>
  );
}

function Person({ member }: { member: ServerMember | null }) {
  return (
    <span className="log-details__person">
      {member ? <img src={member.avatarUrl} alt="" draggable={false} /> : null}
      {member?.displayName ?? "Someone"}
    </span>
  );
}

function Character({ character }: { character: LogCharacter }) {
  const { name, series, imageUrl, kakera } = character;
  return (
    <li className="log-details__character">
      {imageUrl ? (
        <img
          className="log-details__cover"
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      ) : (
        <span className="log-details__cover" />
      )}
      <span className="log-details__info">
        <span className="log-details__name">{name ?? "Not in the catalog"}</span>
        {series ? <span className="log-details__series">{series}</span> : null}
        {kakera === null ? null : (
          <span className="log-details__kakera">
            <KakeraIcon />
            {formatKakera(kakera)}
            <span className="visually-hidden"> kakera</span>
          </span>
        )}
      </span>
    </li>
  );
}
