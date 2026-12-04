import { Outlet, useNavigation } from "react-router";

export function Root() {
  const navigation = useNavigation();
  return (
    <>
      {navigation.state === "idle" ? null : (
        <div className="progress-bar" role="progressbar" aria-label="Loading" />
      )}
      <Outlet />
    </>
  );
}

export function RootFallback() {
  return (
    <div className="page-loading" role="status">
      <span className="spinner" />
      <span className="visually-hidden">Loading…</span>
    </div>
  );
}
