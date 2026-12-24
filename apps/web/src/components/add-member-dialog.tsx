import type { Guild, Member, ServerMember } from "@mudae-watcher/api-contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { KeyboardEvent } from "react";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { addMember } from "../api.ts";
import { matchesName, withPerson } from "../members/roster.ts";
import type { Spot } from "../members/spread.ts";
import { HOLE, spreadAround } from "../members/spread.ts";
import { addableMembersQuery, membersQuery } from "../queries.ts";
import { isBackdropClick, useModal } from "./dialog.ts";
import { GuildIcon } from "./guild-icon.tsx";

type AddMemberDialogProps = {
  guild: Guild;
  viewerId: string;
  open: boolean;
  // What the member picker was searching for when it opened this.
  initialFind: string;
  onClose: () => void;
};

// Everyone in the Discord server the bot has not seen play, spread around the server's icon: pick
// one to add them, and their collection opens.
export function AddMemberDialog({
  guild,
  viewerId,
  open,
  initialFind,
  onClose,
}: AddMemberDialogProps) {
  const dialogRef = useModal(open);
  const titleId = useId();
  const [find, setFind] = useState(initialFind);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const addable = useQuery({ ...addableMembersQuery(guild.id), enabled: open });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const add = useMutation({
    mutationFn: (person: ServerMember) => addMember(guild.id, person.id),
    onSuccess: async (member) => {
      queryClient.setQueryData(membersQuery(guild.id).queryKey, (members: Array<Member> = []) =>
        withPerson(members, member),
      );
      queryClient.removeQueries({ queryKey: addableMembersQuery(guild.id).queryKey });
      onClose();
      await navigate({
        to: "/servers/$guildId/collection",
        params: { guildId: guild.id },
        search: { member: member.id === viewerId ? undefined : member.id },
      });
    },
  });
  const selected = addable.data?.find(({ id }) => id === selectedId);

  return (
    <dialog
      className="dialog add-member-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (isBackdropClick(event)) {
          onClose();
        }
      }}
    >
      <div className="dialog__header">
        <h2 className="dialog__title" id={titleId}>
          Add someone
        </h2>
        <button className="dialog__close" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <p className="add-member-dialog__lead">
        Everyone in {guild.name} Mudae Watcher hasn’t seen play yet.
      </p>
      <div className="add-member-dialog__search">
        <svg
          className="add-member-dialog__search-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          className="series-filter__find add-member-dialog__find"
          type="search"
          value={find}
          placeholder="Find someone"
          aria-label="Find someone"
          disabled={!addable.data?.length}
          onChange={(event) => {
            setFind(event.target.value);
          }}
        />
      </div>
      <div className="add-member-dialog__stage">
        {addable.data && addable.data.length > 0 ? (
          <MemberSpread
            guild={guild}
            people={addable.data}
            find={find}
            selectedId={selectedId}
            locked={add.isPending}
            onSelect={(id) => {
              add.reset();
              setSelectedId((current) => (current === id ? null : id));
            }}
          />
        ) : (
          <div className="spread spread--empty">
            <div className="spread__hub">
              <GuildIcon guild={guild} size="lg" />
            </div>
            <p className="spread__status" role={addable.isError ? "alert" : "status"}>
              {addable.isError
                ? "Couldn’t list this server’s members."
                : addable.data
                  ? "Everyone here is already watched."
                  : "Looking around the server…"}
            </p>
          </div>
        )}
      </div>
      <div className="add-member-dialog__footer">
        {add.isError ? (
          <p className="add-member-dialog__error" role="alert">
            {add.error.message}
          </p>
        ) : null}
        {selected ? (
          <button
            className="button button--primary add-member-dialog__add"
            type="button"
            disabled={add.isPending}
            onClick={() => {
              add.mutate(selected);
            }}
          >
            <img
              className="add-member-dialog__avatar"
              src={selected.avatarUrl}
              alt=""
              draggable={false}
            />
            <span className="add-member-dialog__add-label">
              {add.isPending ? "Adding" : "Add"} {selected.displayName}
            </span>
          </button>
        ) : (
          <p className="add-member-dialog__hint">
            {addable.data?.length ? "Pick someone to add them." : " "}
          </p>
        )}
      </div>
    </dialog>
  );
}

type MemberSpreadProps = {
  guild: Guild;
  people: ReadonlyArray<ServerMember>;
  find: string;
  selectedId: string | null;
  locked: boolean;
  onSelect: (id: string) => void;
};

function MemberSpread({ guild, people, find, selectedId, locked, onSelect }: MemberSpreadProps) {
  const spread = useMemo(() => spreadAround(people.length), [people.length]);
  const stageRef = useRef<HTMLDivElement>(null);
  const shown = useMemo(
    () => new Set(people.filter((person) => matchesName(person, find)).map(({ id }) => id)),
    [people, find],
  );
  const firstShown = people.find(({ id }) => shown.has(id))?.id;
  const focusableId = selectedId !== null && shown.has(selectedId) ? selectedId : firstShown;
  useLayoutEffect(() => {
    stageRef.current?.style.setProperty("--size", String(spread.size));
    stageRef.current?.style.setProperty("--hole", String(HOLE));
  }, [spread.size]);

  // Arrow keys walk the spiral from the centre out; Tab leaves it.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = arrowStep(event.key);
    if (step === 0) {
      return;
    }
    event.preventDefault();
    const buttons = Array.from(
      stageRef.current?.querySelectorAll<HTMLButtonElement>(".spread-member:not(:disabled)") ?? [],
    );
    const index = buttons.findIndex((button) => button.matches(":focus"));
    buttons.at((index + step) % buttons.length)?.focus();
  }

  return (
    <div
      className="spread"
      ref={stageRef}
      role="group"
      aria-label="People to add"
      onKeyDown={onKeyDown}
    >
      <div className="spread__hub">
        <GuildIcon guild={guild} size="lg" />
      </div>
      {people.map((person, index) => {
        const spot = spread.spots[index];
        return spot ? (
          <SpreadMember
            key={person.id}
            person={person}
            spot={spot}
            hidden={!shown.has(person.id)}
            selected={person.id === selectedId}
            focusable={person.id === focusableId}
            locked={locked}
            onSelect={onSelect}
          />
        ) : null;
      })}
    </div>
  );
}

function arrowStep(key: string): number {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return 1;
    case "ArrowLeft":
    case "ArrowUp":
      return -1;
    default:
      return 0;
  }
}

type SpreadMemberProps = {
  person: ServerMember;
  spot: Spot;
  hidden: boolean;
  selected: boolean;
  focusable: boolean;
  locked: boolean;
  onSelect: (id: string) => void;
};

function SpreadMember({
  person,
  spot,
  hidden,
  selected,
  focusable,
  locked,
  onSelect,
}: SpreadMemberProps) {
  const ref = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const style = ref.current?.style;
    style?.setProperty("--x", String(spot.x));
    style?.setProperty("--y", String(spot.y));
    style?.setProperty("--wave", String(spot.wave));
  }, [spot]);

  return (
    <button
      className="spread-member"
      type="button"
      ref={ref}
      disabled={hidden || locked}
      data-hidden={hidden ? "" : undefined}
      tabIndex={focusable ? 0 : -1}
      aria-pressed={selected}
      onClick={() => {
        onSelect(person.id);
      }}
    >
      <img
        className="spread-member__avatar"
        src={person.avatarUrl}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
      />
      <span className="spread-member__name">{person.displayName}</span>
    </button>
  );
}
