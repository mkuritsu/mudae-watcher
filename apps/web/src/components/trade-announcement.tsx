import type { Announcement } from "@mudae-watcher/api-contract";

import { CopyButton } from "./copy-button.tsx";

type TradeAnnouncementProps = {
  announcement: Announcement;
  partnerName: string;
};

function describe(announcement: Announcement, partnerName: string): string | null {
  switch (announcement) {
    case null:
    case "sent":
      return null;
    case "no-channel":
      return `${partnerName} wasn’t pinged: this server has no trade channel yet.`;
    case "failed":
      return `Mudae Watcher’s bot couldn’t ping ${partnerName}.`;
  }
}

export function TradeAnnouncement({ announcement, partnerName }: TradeAnnouncementProps) {
  const problem = describe(announcement, partnerName);
  if (problem === null) {
    return null;
  }
  return (
    <p className="trade-announcement" role="status">
      {problem}
      <CopyButton text={location.href} what="link">
        Copy link
      </CopyButton>
    </p>
  );
}
