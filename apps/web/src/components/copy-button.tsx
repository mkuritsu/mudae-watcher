import { useCopy } from "../use-copy.ts";

type CopyButtonProps = {
  text: string;
  what: string;
  children?: string;
  className?: string;
};

export function CopyButton({ text, what, children = "Copy", className = "" }: CopyButtonProps) {
  const { copied, copy } = useCopy(text, what);
  return (
    <button
      className={`copy-button ${className}`}
      type="button"
      aria-label={copied ? "Copied" : `Copy ${what}`}
      onClick={copy}
    >
      {copied ? "Copied" : children}
    </button>
  );
}
