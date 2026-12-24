import { createFileRoute, redirect } from "@tanstack/react-router";

import { CollectionSearch } from "../../../collection/search.ts";

export const Route = createFileRoute("/_authenticated/servers/$guildId")({
  validateSearch: CollectionSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/servers/$guildId/collection", params, search, replace: true });
  },
});
