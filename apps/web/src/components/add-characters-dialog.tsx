import type { User } from "@mudae-watcher/api-contract";
import { MAX_ADDED_CHARACTERS } from "@mudae-watcher/api-contract";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SubmitEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";

import { addCharacters } from "../api.ts";
import { membersQuery } from "../queries.ts";
import { characterLines } from "../sync/character-lines.ts";

type AddCharactersProps = {
  guildId: string;
  viewer: User;
};

function PlusIcon() {
  return (
    <svg className="button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

// For people who manage the server: names typed one per line, added to a member's collection.
export function AddCharacters({ guildId, viewer }: AddCharactersProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        className="button button--ghost button--small"
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <PlusIcon />
        Add characters
      </button>
      {open ? (
        <AddCharactersDialog
          guildId={guildId}
          viewer={viewer}
          onClose={() => {
            setOpen(false);
            triggerRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

type DialogProps = AddCharactersProps & { onClose: () => void };

function AddCharactersDialog({ guildId, viewer, onClose }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [userId, setUserId] = useState(viewer.id);
  const [text, setText] = useState("");
  const names = characterLines(text);
  const { data: members, isPending: loadingMembers } = useQuery(membersQuery(guildId));
  const options = members?.some(({ id }) => id === viewer.id)
    ? members
    : [{ ...viewer }, ...(members ?? [])];
  const {
    mutate: add,
    isPending: adding,
    error,
  } = useMutation({
    mutationFn: () => addCharacters(guildId, { userId, names }),
    onSuccess: onClose,
  });
  const tooMany = names.length > MAX_ADDED_CHARACTERS;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (names.length > 0 && !tooMany) {
      add();
    }
  }

  return (
    <dialog
      className="dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form className="dialog__form" onSubmit={submit}>
        <h2 className="dialog__title" id={titleId}>
          Add characters
        </h2>
        <p className="dialog__text">
          One name per line, as Mudae writes it. Each one is matched in Mudae Watcher’s database,
          and nothing is added unless they all are found.
        </p>
        <label className="field">
          <span className="field__label">Collection</span>
          <select
            className="field__input"
            value={userId}
            disabled={loadingMembers}
            onChange={(event) => {
              setUserId(event.target.value);
            }}
          >
            {options.map((member) => (
              <option key={member.id} value={member.id}>
                {member.id === viewer.id ? `${member.displayName} (you)` : member.displayName}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Characters</span>
          <textarea
            className="field__input field__input--lines"
            rows={10}
            spellCheck={false}
            placeholder={"Rem\nMegumin\nSatoru Gojo"}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
          <span className="field__hint">
            {tooMany
              ? `At most ${MAX_ADDED_CHARACTERS.toLocaleString("en")} at a time`
              : `${names.length} ${names.length === 1 ? "character" : "characters"}`}
          </span>
        </label>
        {error ? (
          <p className="dialog__error" role="alert">
            {error.message}
          </p>
        ) : null}
        <div className="dialog__actions">
          <button className="button button--ghost" type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className="button button--primary"
            type="submit"
            disabled={adding || names.length === 0 || tooMany}
          >
            Add {names.length > 0 ? names.length : ""}
          </button>
        </div>
      </form>
    </dialog>
  );
}
