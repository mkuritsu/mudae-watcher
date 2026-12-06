import type { Guild } from "@mudae-watcher/api-contract";
import { LoginError } from "@mudae-watcher/api-contract";
import type { QueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { Ref } from "react";
import { z } from "zod";

import { LOGIN_URL } from "../api.ts";
import logoUrl from "../assets/logo-large.jpg";
import { restoreView } from "../collection/saved-view.ts";
import { DiscordLogo } from "../components/discord-logo.tsx";
import type { RevealKind } from "../landing/intro.ts";
import { Magnifier } from "../landing/magnifier.tsx";
import { RollField } from "../landing/roll-field.tsx";
import { Spotlight } from "../landing/spotlight.tsx";
import { useLandingIntro } from "../landing/use-landing-intro.ts";
import { useRollHover } from "../landing/use-roll-hover.ts";
import { forgetLastServer, lastServer } from "../last-server.ts";
import { loadGuilds, loadUser } from "../session.ts";

export const Route = createFileRoute("/")({
  validateSearch: z.object({ loginError: LoginError.optional().catch(undefined) }),
  beforeLoad: async ({ context: { queryClient } }) => {
    const user = await loadUser(queryClient);
    if (!user) {
      return;
    }
    const guildId = await lastWatchedServer(queryClient);
    if (guildId !== null) {
      throw redirect({
        to: "/servers/$guildId",
        params: { guildId },
        search: restoreView(guildId, user.id, {}),
      });
    }
    throw redirect({ to: "/dashboard" });
  },
  component: LandingPage,
});

// The server seen last, while it is still watched. Errors are left for the dashboard to show.
async function lastWatchedServer(queryClient: QueryClient) {
  const guildId = lastServer();
  if (guildId === null) {
    return null;
  }
  let guilds: Array<Guild>;
  try {
    guilds = await loadGuilds(queryClient);
  } catch {
    return null;
  }
  if (guilds.some(({ id, registered }) => id === guildId && registered)) {
    return guildId;
  }
  forgetLastServer();
  return null;
}

const loginErrorMessages: Record<LoginError, string> = {
  cancelled: "Login was cancelled. You can try again whenever you’re ready.",
  failed: "We couldn’t log you in with Discord. Please try again.",
};

function LandingPage() {
  const { loginError } = Route.useSearch();
  const intro = useLandingIntro(loginError === undefined);
  const { refs } = intro;
  useRollHover(refs.root);
  const animated = intro.status === "playing" || intro.status === "played";

  return (
    <main
      className={`landing landing--${intro.status}${animated ? " landing--animated" : ""}`}
      ref={refs.root}
    >
      <LandingScene
        loginError={loginError}
        reveals={intro.reveals}
        sceneRef={refs.scene}
        heroRef={refs.hero}
        logoRef={refs.logo}
        focusRef={refs.focus}
      />
      <Spotlight />
      <Magnifier
        ref={refs.magnifier}
        zoomRef={refs.zoom}
        trackRef={refs.track}
        frameRef={refs.frame}
      >
        <LandingScene loginError={loginError} reveals={intro.reveals} lens />
      </Magnifier>
      {intro.status === "playing" ? (
        <button
          className="button button--ghost button--small landing__skip"
          type="button"
          onClick={intro.skip}
        >
          Skip intro
        </button>
      ) : null}
    </main>
  );
}

type LandingSceneProps = {
  loginError: LoginError | undefined;
  reveals: ReadonlyMap<number, RevealKind>;
  lens?: boolean;
  sceneRef?: Ref<HTMLDivElement>;
  heroRef?: Ref<HTMLDivElement>;
  logoRef?: Ref<HTMLImageElement>;
  focusRef?: Ref<HTMLSpanElement>;
};

// Rendered twice: once as the page and once, magnified and inert, inside the magnifying glass.
function LandingScene({
  loginError,
  reveals,
  lens = false,
  sceneRef,
  heroRef,
  logoRef,
  focusRef,
}: LandingSceneProps) {
  // The letter under the glass is its own box, which would split the word for screen readers.
  const title = (
    <>
      <span className="visually-hidden">Mudae Watcher</span>
      <span className="landing__word" aria-hidden="true">
        Mudae
      </span>{" "}
      <span className="landing__word" aria-hidden="true">
        Watch
        <span className="landing__focus" ref={focusRef}>
          e
        </span>
        r
      </span>
    </>
  );
  const login = (
    <>
      <DiscordLogo />
      Continue with Discord
    </>
  );
  const loginClassName = "button button--discord button--large landing__login";

  return (
    <div className={lens ? "landing__scene landing__scene--lens" : "landing__scene"} ref={sceneRef}>
      <div className="landing__backdrop" />
      <RollField variant={lens ? "detailed" : "ghost"} reveals={reveals} />
      <div className="landing__hero" ref={heroRef}>
        <img className="landing__logo" ref={logoRef} src={logoUrl} alt="" width={96} height={96} />
        {lens ? (
          <p className="landing__title">{title}</p>
        ) : (
          <h1 className="landing__title">{title}</h1>
        )}
        <p className="landing__description">
          See every claim, wish and kakera on your Discord server.
        </p>
        {loginError ? (
          <p className="notice notice--error landing__notice" role={lens ? undefined : "alert"}>
            {loginErrorMessages[loginError]}
          </p>
        ) : null}
        {lens ? (
          <span className={loginClassName}>{login}</span>
        ) : (
          <a className={loginClassName} href={LOGIN_URL}>
            {login}
          </a>
        )}
      </div>
    </div>
  );
}
