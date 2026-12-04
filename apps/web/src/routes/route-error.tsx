import { isRouteErrorResponse, useRevalidator, useRouteError } from "react-router";

import { HttpError } from "../api.ts";

function describe(error: unknown) {
  if (HttpError.is(error)) {
    return error.message;
  }
  if (isRouteErrorResponse(error)) {
    return `${error.status} ${error.statusText}`;
  }
  return "Something unexpected happened.";
}

export function RouteError() {
  const error = useRouteError();
  const revalidator = useRevalidator();

  return (
    <div className="standalone" role="alert">
      <title>Something went wrong · Mudae Watcher</title>
      <h1 className="standalone__title">Something went wrong</h1>
      <p className="standalone__text">{describe(error)}</p>
      <button
        className="button button--primary"
        type="button"
        disabled={revalidator.state !== "idle"}
        onClick={() => {
          void revalidator.revalidate();
        }}
      >
        Try again
      </button>
    </div>
  );
}
