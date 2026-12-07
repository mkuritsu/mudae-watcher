import type { Guild, Member } from "@mudae-watcher/api-contract";
import { Link } from "@tanstack/react-router";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { restoreView } from "../collection/saved-view.ts";
import { ClaimIcon } from "../landing/mudae-icons.tsx";
import { matchesName } from "../members/roster.ts";
import { useSettings } from "../settings.ts";
import { possessive } from "../sync/progress.ts";
import { AddMemberDialog } from "./add-member-dialog.tsx";
import { CursorTip } from "./cursor-tip.tsx";
import { usePopover } from "./use-popover.ts";

type MemberPickerProps = {
  guild: Guild;
  // The viewer first, then everyone else.
  members: ReadonlyArray<Member>;
  viewerId: string;
  selected: Member;
};

// Past this many members, a box to find one by name.
const FIND_FROM = 8;

// Whose collection the page shows: every member the bot has seen play in the server. Each one is
// a link that opens their collection with its own saved view. The server's admins can add anyone
// else in it from the button at the end of the list, which everyone sees.
export function MemberPicker({ guild, members, viewerId, selected }: MemberPickerProps) {
  const guildId = guild.id;
  const { open, rootRef, triggerRef, panelId, toggle } = usePopover();
  const [find, setFind] = useState("");
  const [adding, setAdding] = useState({ open: false, session: 0, find: "" });
  const adminOnlyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const findable = members.length > FIND_FROM;
  const own = selected.id === viewerId;
  const { saveViews } = useSettings();

  const shown = useMemo(
    () => members.filter((member) => matchesName(member, find)),
    [members, find],
  );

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
    const links = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>("a, .member-picker__add") ?? [],
    );
    const index = links.findIndex((link) => link.matches(":focus"));
    const step = event.key === "ArrowDown" ? 1 : -1;
    links.at(index === -1 && step < 0 ? -1 : (index + step) % links.length)?.focus();
  }

  function startAdding() {
    toggle();
    setAdding(({ session }) => ({ open: true, session: session + 1, find: find.trim() }));
  }

  return (
    <>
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
          <img
            className="member-picker__avatar"
            src={selected.avatarUrl}
            alt=""
            draggable={false}
          />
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
              <p className="series-filter__empty">No members match. Not watched yet?</p>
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
            <button
              className="member-picker__add"
              type="button"
              aria-disabled={!guild.canManage}
              aria-describedby={guild.canManage ? undefined : adminOnlyId}
              onClick={guild.canManage ? startAdding : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add someone
            </button>
            {createPortal(
              <CursorTip
                id={adminOnlyId}
                areaRef={panelRef}
                selector='.member-picker__add[aria-disabled="true"]'
              >
                Only admins can add people
              </CursorTip>,
              document.body,
            )}
          </div>
        ) : null}
      </div>
      {guild.canManage ? (
        <AddMemberDialog
          key={adding.session}
          guild={guild}
          viewerId={viewerId}
          open={adding.open}
          initialFind={adding.find}
          onClose={() => {
            setAdding((current) => ({ ...current, open: false }));
          }}
        />
      ) : null}
    </>
  );
}
