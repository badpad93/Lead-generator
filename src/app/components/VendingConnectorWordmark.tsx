/**
 * The Vending Connector wordmark: real text in the site sans, so it stays
 * sharp at any size. Presentational only; links, accessible names, sizing
 * (through font size) and responsive placement belong to the caller.
 *
 * Vinnie green is too faint for this text on white (about 2.7:1), so on
 * light backgrounds "Connector" sits on a navy backing (about 6.9:1). The
 * dark variant is for the near-black footer, where green needs no backing.
 */
export type WordmarkVariant = "stacked" | "compact" | "dark";

interface Props {
  variant?: WordmarkVariant;
  className?: string;
}

export default function VendingConnectorWordmark({ variant = "stacked", className = "" }: Props) {
  if (variant === "compact") {
    return <span className={`inline-block font-sans font-black leading-none text-navy ${className}`}>V</span>;
  }
  const dark = variant === "dark";
  return (
    <span className={`inline-flex flex-col items-start font-sans font-bold leading-[1.25] ${className}`}>
      <span className={`px-1 ${dark ? "text-white" : "text-navy"}`}>Vending</span>
      <span className={`px-1 text-vinnie-green ${dark ? "" : "rounded-sm bg-navy"}`}>Connector</span>
    </span>
  );
}
