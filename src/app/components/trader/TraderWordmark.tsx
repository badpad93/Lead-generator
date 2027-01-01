import { ArrowLeftRight } from "lucide-react";

/**
 * The Vending Trader mark: the site sans in the brand navy and green with a
 * small exchange-arrow tile. Text, so it stays sharp at any size; the font
 * size comes from the caller. Always reads as part of Vending Connector.
 */
interface Props {
  tone?: "light" | "dark";
  className?: string;
  /** Adds the "Powered by Vending Connector" line. */
  endorsed?: boolean;
}

export default function TraderWordmark({ tone = "light", className = "", endorsed = false }: Props) {
  const dark = tone === "dark";
  return (
    <span className={`inline-flex items-center gap-[0.5em] font-sans ${className}`}>
      <span className="inline-flex h-[1.9em] w-[1.9em] shrink-0 items-center justify-center rounded-[0.45em] bg-green-primary text-navy" aria-hidden="true">
        <ArrowLeftRight className="h-[1.15em] w-[1.15em]" strokeWidth={2.5} />
      </span>
      <span className="flex flex-col">
        <span className="whitespace-nowrap font-bold leading-tight tracking-tight">
          <span className={dark ? "text-white" : "text-navy"}>Vending</span> <span className={dark ? "text-green-primary" : "text-vinnie-green"}>Trader</span>
        </span>
        {endorsed && <span className={`whitespace-nowrap text-[max(0.5em,0.6875rem)] leading-tight ${dark ? "text-navy-100" : "text-gray-500"}`}>Powered by Vending Connector</span>}
      </span>
    </span>
  );
}
