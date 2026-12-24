import type { ChatMessage, TradePerson } from "@mudae-watcher/api-contract";
import { MAX_CHAT_MESSAGE_LENGTH } from "@mudae-watcher/api-contract";
import type { SubmitEvent } from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";

type TradeChatProps = {
  messages: ReadonlyArray<ChatMessage>;
  own: TradePerson;
  other: TradePerson;
  onSend: (text: string) => void;
  connected: boolean;
};

const sentTime = new Intl.DateTimeFormat("en", { timeStyle: "short" });

export function TradeChat({ messages, own, other, onSend, connected }: TradeChatProps) {
  const [text, setText] = useState("");
  const titleId = useId();
  const logRef = useRef<HTMLOListElement>(null);

  useLayoutEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages]);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (connected && text.trim() !== "") {
      onSend(text.trim());
      setText("");
    }
  }

  return (
    <section className="trade-chat" aria-labelledby={titleId}>
      <h2 className="trade-chat__title" id={titleId}>
        Chat
      </h2>
      {messages.length === 0 ? (
        <p className="trade-chat__empty">Say hi to {other.displayName}.</p>
      ) : (
        <ol className="trade-chat__log" role="log" ref={logRef}>
          {messages.map((message, index) => {
            const isOwn = message.userId === own.id;
            const author = isOwn ? own : other;
            const continues = messages[index - 1]?.userId === message.userId;
            const isLast = messages[index + 1]?.userId !== message.userId;
            return (
              <li
                key={message.id}
                className="trade-chat__message"
                data-own={isOwn ? "" : undefined}
                data-continues={continues ? "" : undefined}
              >
                <span className="trade-chat__avatar">
                  {isLast ? <img src={author.avatarUrl} alt="" draggable={false} /> : null}
                </span>
                <p className="trade-chat__bubble">
                  <span className="visually-hidden">{isOwn ? "You" : other.displayName}: </span>
                  {message.text}
                </p>
                <time className="trade-chat__time" dateTime={message.sentAt}>
                  {sentTime.format(Date.parse(message.sentAt))}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      <form className="trade-chat__form" onSubmit={submit}>
        <input
          className="series-filter__find"
          value={text}
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          placeholder={`Message ${other.displayName}`}
          aria-label={`Message ${other.displayName}`}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <button
          className="button button--ghost button--small"
          type="submit"
          disabled={!connected || text.trim() === ""}
        >
          Send
        </button>
      </form>
    </section>
  );
}
