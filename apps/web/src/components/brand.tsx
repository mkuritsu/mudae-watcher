import logoUrl from "../assets/logo.jpg";

export function Brand() {
  return (
    <span className="brand">
      <img className="brand__logo" src={logoUrl} alt="" width={32} height={32} />
      <span className="brand__name">Mudae Watcher</span>
    </span>
  );
}
