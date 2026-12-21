import { useEffect, useState } from "react";

import { readSettings } from "../settings.ts";
import { LATEST_VERSION, readVersion, saveReadVersion, useReadVersion } from "./read-version.ts";

export function useChangelog() {
  // Taken once, before this visit saves anything else that would make a new visitor look known.
  const [versionOnArrival] = useState(readVersion);
  const [open, setOpen] = useState(
    () => versionOnArrival < LATEST_VERSION && readSettings().changelogPopup,
  );
  const lastRead = useReadVersion();

  useEffect(() => {
    saveReadVersion(versionOnArrival);
  }, [versionOnArrival]);

  return {
    open,
    lastRead,
    unread: lastRead < LATEST_VERSION,
    show: () => {
      setOpen(true);
    },
    close: () => {
      setOpen(false);
      saveReadVersion(LATEST_VERSION);
    },
  };
}
