import type { Member } from "@mudae-watcher/api-contract";
import { useEffectEvent, useId, useLayoutEffect, useRef } from "react";

import { guildHue } from "../guilds.ts";
import { ClaimIcon } from "../landing/mudae-icons.tsx";
import type { WheelDriver } from "../trading/drive-wheel.ts";
import { driveWheel } from "../trading/drive-wheel.ts";
import { avatarAt } from "../trading/partners.ts";

type PartnerWheelProps = {
  people: ReadonlyArray<Member>;
  selected: Member;
  onSelect: (id: string) => void;
};

export function PartnerWheel({ people, selected, onSelect }: PartnerWheelProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<WheelDriver | null>(null);
  const name = useId();
  const inputId = useId();

  function select(person: Member | undefined) {
    if (person && person.id !== selected.id) {
      onSelect(person.id);
    }
  }

  function turnBy(step: number) {
    const index = wheelRef.current?.turnBy(step);
    select(index === undefined ? undefined : people[index]);
  }

  const start = useEffectEvent(() => people.findIndex(({ id }) => id === selected.id));
  const onPass = useEffectEvent((index: number) => {
    select(people[index]);
  });

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const wheel = driveWheel(track, {
      people: people.length,
      start: start(),
      onPass: (index) => {
        onPass(index);
      },
    });
    wheelRef.current = wheel;
    return () => {
      wheel.stop();
      wheelRef.current = null;
    };
  }, [people]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track?.contains(document.activeElement)) {
      track
        .querySelector<HTMLInputElement>("input[type=radio]:checked")
        ?.focus({ preventScroll: true });
    }
  }, [selected.id]);

  return (
    <div className="partner-wheel">
      <div
        className="partner-wheel__track"
        ref={trackRef}
        role="radiogroup"
        aria-label="Trade with"
      >
        {people.map((person, index) => (
          <label
            className="partner-slot"
            data-picked={person.id === selected.id ? "" : undefined}
            key={person.id}
          >
            <input
              className="visually-hidden"
              id={`${inputId}-${person.id}`}
              type="radio"
              name={name}
              checked={person.id === selected.id}
              onChange={() => {
                wheelRef.current?.turnTo(index);
                select(person);
              }}
            />
            <Partner person={person} />
          </label>
        ))}
        {people.length === 2
          ? people.map((person) => (
              <label
                className="partner-slot"
                data-picked={person.id === selected.id ? "" : undefined}
                htmlFor={`${inputId}-${person.id}`}
                aria-hidden="true"
                key={`${person.id}-again`}
              >
                <Partner person={person} />
              </label>
            ))
          : null}
      </div>
      {people.length > 1 ? (
        <>
          <TurnButton
            label="Previous"
            path="M14.500 6 8.500 12l6 6"
            onClick={() => {
              turnBy(-1);
            }}
          />
          <TurnButton
            label="Next"
            path="m9.500 6 6 6-6 6"
            onClick={() => {
              turnBy(1);
            }}
          />
        </>
      ) : null}
    </div>
  );
}

function Partner({ person }: { person: Member }) {
  return (
    <>
      <span className={`partner-slot__avatar hue-${guildHue(person.id)}`}>
        <img
          src={avatarAt(person.avatarUrl, 512)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </span>
      <span className="partner-slot__name">{person.displayName}</span>
      <span className="partner-slot__count">
        <ClaimIcon />
        {person.characterCount.toLocaleString("en")}
        <span className="visually-hidden"> claimed</span>
      </span>
    </>
  );
}

type TurnButtonProps = {
  label: "Previous" | "Next";
  path: string;
  onClick: () => void;
};

function TurnButton({ label, path, onClick }: TurnButtonProps) {
  return (
    <button
      className={`partner-wheel__turn partner-wheel__turn--${label.toLowerCase()}`}
      type="button"
      aria-label={label}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={path} />
      </svg>
    </button>
  );
}
