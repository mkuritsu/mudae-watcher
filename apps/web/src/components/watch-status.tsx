type WatchStatusProps = {
  registered: boolean;
};

export function WatchStatus({ registered }: WatchStatusProps) {
  return (
    <span className={`watch-status ${registered ? "watch-status--on" : ""}`}>
      {registered ? "Watching" : "Not watched"}
    </span>
  );
}
