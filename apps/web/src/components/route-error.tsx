import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { HttpError } from "../api.ts";

export function RouteError({ error }: ErrorComponentProps) {
  const router = useRouter();
  const retrying = useRouterState({ select: (state) => state.status === "pending" });
  const { reset } = useQueryErrorResetBoundary();

  useEffect(() => {
    reset();
  }, [reset]);

  return (
    <div className="standalone" role="alert">
      <title>Something went wrong · Mudae Watcher</title>
      <h1 className="standalone__title">Something went wrong</h1>
      <p className="standalone__text">
        {HttpError.is(error) ? error.message : "Something unexpected happened."}
      </p>
      <button
        className="button button--primary"
        type="button"
        disabled={retrying}
        onClick={() => {
          void router.invalidate();
        }}
      >
        Try again
      </button>
    </div>
  );
}
