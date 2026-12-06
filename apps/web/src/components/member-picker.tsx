import type { Member } from "@mudae-watcher/api-contract";
import { Link } from "@tanstack/react-router";
import type { KeyboardEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { restoreView } from "../collection/saved-view.ts";
import { ClaimIcon } from "../landing/mudae-icons.tsx";
import { useSettings } from "../settings.ts";
import { possessive } from "../sync/progress.ts";
import { usePopover } from "./use-popover.ts";

type MemberPickerProps = {
  guildId: string;
  // The viewer first, then everyone else.
  members: ReadonlyArray<Member>;
  viewerId: string;
  selected: Member;
};

// Past this many members, a box to find one by name.
const FIND_FROM = 8;

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mark}/gu, "")
    .toLowerCase();
}

// Whose collection the page shows: every member the bot has seen play in the server. Each one is
// a link that opens their collection with its own saved view.
export function MemberPicker({ guildId, members, viewerId, selected }: MemberPickerProps) {
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const [find, setFind] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const findable = members.length > FIND_FROM;
  const own = selected.id === viewerId;
  const { saveViews } = useSettings();

  const shown = useMemo(() => {
    const needle = normalize(find.trim());
    return needle
      ? members.filter((member) =>
          [member.displayName, member.username].some((name) => normalize(name).includes(needle)),
        )
      : members;
  }, [members, find]);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (findRef.current) {
      findRef.current.focus();
    } else {
      panelRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    }
  }, [open]);

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const links = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("a") ?? []);
    const index = links.findIndex((link) => link.matches(":focus"));
    const step = event.key === "ArrowDown" ? 1 : -1;
    links.at(index === -1 && step < 0 ? -1 : (index + step) % links.length)?.focus();
  }

  return (
    <div className="toolbar-popover member-picker" ref={rootRef}>
      <button
        className="toolbar-button member-picker__trigger"
        type="button"
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Showing ${possessive(own ? null : selected.displayName)} collection`}
        onClick={toggle}
      >
        <img className="member-picker__avatar" src={selected.avatarUrl} alt="" draggable={false} />
        <span className="member-picker__name">{selected.displayName}</span>
        {own ? <span className="member-picker__you">You</span> : null}
        <svg className="toolbar-button__caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {open ? (
        <div
          className="toolbar-popover__panel member-picker__panel"
          id={panelId}
          role="dialog"
          aria-label="Collections"
          ref={panelRef}
          onKeyDown={onPanelKeyDown}
        >
          {findable ? (
            <input
              className="series-filter__find"
              type="search"
              ref={findRef}
              value={find}
              placeholder="Find a member"
              aria-label="Find a member"
              onChange={(event) => {
                setFind(event.target.value);
              }}
            />
          ) : null}
          {shown.length === 0 ? (
            <p className="series-filter__empty">No members match.</p>
          ) : (
            <ul className="member-picker__list">
              {shown.map((member) => (
                <li key={member.id}>
                  <Link
                    className="member-option"
                    to="/servers/$guildId"
                    params={{ guildId }}
                    search={() => ({
                      member: member.id === viewerId ? undefined : member.id,
                      ...(saveViews && restoreView(guildId, member.id, {})),
                    })}
                    aria-current={member.id === selected.id ? "page" : undefined}
                    // Else the viewer's `member: undefined` matches any URL and the router marks it current.
                    activeOptions={{ explicitUndefined: true }}
                    onClick={toggle}
                  >
                    <img
                      className="member-option__avatar"
                      src={member.avatarUrl}
                      alt=""
                      draggable={false}
                    />
                    <span className="member-option__name" title={member.displayName}>
                      {member.displayName}
                    </span>
                    {member.id === viewerId ? (
                      <span className="member-picker__you">You</span>
                    ) : null}
                    <span className="member-option__count">
                      <ClaimIcon />
                      {member.characterCount.toLocaleString("en")}
                      <span className="visually-hidden"> claimed</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
