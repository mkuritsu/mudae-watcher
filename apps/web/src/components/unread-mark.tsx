export function UnreadMark() {
  return (
    <span className="unread-mark">
      <span aria-hidden="true">!</span>
      <span className="visually-hidden">(something new)</span>
    </span>
  );
}
