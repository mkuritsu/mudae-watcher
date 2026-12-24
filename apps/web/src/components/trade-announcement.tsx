import type { Announcement } from "@mudae-watcher/api-contract";

import { CopyButton } from "./copy-button.tsx";

type TradeAnnouncementProps = {
  announcement: Announcement;
  partnerName: string;
};

function describe(announcement: Announcement, partnerName: string): string {
  switch (announcement) {
    case null:
      return `Telling ${partnerName} on Discord…`;
    case "sent":
      return `${partnerName} was pinged on Discord.`;
    case "no-channel":
      return `${partnerName} wasn’t pinged: this server has no trade channel yet.`;
    case "failed":
      return `Mudae Watcher’s bot couldn’t ping ${partnerName}.`;
  }
}

export function TradeAnnouncement({ announcement, partnerName }: TradeAnnouncementProps) {
  return (
    <p className="trade-announcement" role="status">
      {describe(announcement, partnerName)}
      {announcement === null || announcement === "sent" ? null : (
        <CopyButton text={location.href} what="link">
          Copy link
        </CopyButton>
      )}
    </p>
  );
}
