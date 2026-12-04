import claimUrl from "../assets/claim.svg";
import kakeraUrl from "../assets/kakera.webp";
import wishUrl from "../assets/wish.svg";

function MudaeIcon({ src }: { src: string }) {
  return <img className="mudae-icon" src={src} alt="" draggable={false} />;
}

export function KakeraIcon() {
  return <MudaeIcon src={kakeraUrl} />;
}

export function ClaimIcon() {
  return <MudaeIcon src={claimUrl} />;
}

export function WishIcon() {
  return <MudaeIcon src={wishUrl} />;
}
