import Image from "next/image";
import { Lock, MapPin, Zap } from "lucide-react";
import type { ReactNode } from "react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import type {
  LocationPreview,
  LocatorOpportunityPreview,
  MachinePreview,
  RoutePreview,
  SmartCoolerPreview,
} from "@/lib/discovery/previewShapes";

/**
 * Preview cards for the public marketplace teaser. They render only the
 * allowlisted preview shapes (src/lib/discovery/previewShapes.ts); details,
 * prices and contacts live on the real pages behind sign-in.
 */

const CARD =
  "group flex h-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary";

export function Chip({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "green" | "amber" }) {
  const tones = { gray: "bg-gray-100 text-gray-700", green: "bg-green-50 text-green-dark", amber: "bg-amber-50 text-amber-800" };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

function Place({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm text-gray-600">
      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

/** "Sign in to see details" footer shared by gated listing cards. */
function Unlock({ label = "Details with a free account" }: { label?: string }) {
  return (
    <span className="mt-auto flex items-center gap-1.5 border-t border-gray-100 px-4 py-3 text-xs font-semibold text-green-dark">
      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Listing photo; cards without one stay compact rather than show a placeholder. */
function Photo({ src, alt }: { src: string | null; alt: string }) {
  if (!src) return null;
  return (
    <div className="relative aspect-[4/3] bg-navy-50">
      <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 80vw" className="object-contain p-3" />
    </div>
  );
}

const ago = (iso: string | null): string | null => {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "Posted today";
  if (days < 30) return `Posted ${days} day${days === 1 ? "" : "s"} ago`;
  return null;
};

export function LocationCard({ p, event }: { p: LocationPreview; event: string }) {
  const posted = ago(p.postedAt);
  return (
    <TrackedLink href={`/requests/${p.id}`} event={event} eventProps={{ kind: "location" }} className={CARD} data-testid="preview-location">
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-navy">{p.title}</h3>
          {p.urgent && (
            <Chip tone="amber">
              <Zap className="h-3 w-3" aria-hidden="true" />
              Wanted soon
            </Chip>
          )}
        </div>
        <Place>{p.state}</Place>
        {p.machineTypes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.machineTypes.map((t) => <Chip key={t}>{t}</Chip>)}
          </div>
        )}
        {posted && <span className="text-xs text-gray-500">{posted}</span>}
      </div>
      <Unlock label="Business details unlock with the lead" />
    </TrackedLink>
  );
}

interface MachineCardProps {
  p: MachinePreview;
  event: string;
  /** Where the listing opens. */
  base?: string;
  kind?: string;
  /** Footer line; members are not told to create an account. */
  unlock?: string;
}

export function MachineCard({ p, event, base = "/machines-for-sale", kind = "machine", unlock = "Price and details with a free account" }: MachineCardProps) {
  return (
    <TrackedLink href={`${base}/${p.id}`} event={event} eventProps={{ kind }} className={CARD} data-testid={`preview-${kind}`}>
      <Photo src={p.imageUrl} alt={p.title} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 break-words font-semibold text-navy">{p.title}</h3>
        <div className="flex flex-wrap gap-1.5">
          {p.condition && <Chip tone="green">{p.condition}</Chip>}
          {p.typeLabel && <Chip>{p.typeLabel}</Chip>}
        </div>
        <Place>{p.place}</Place>
      </div>
      <Unlock label={unlock} />
    </TrackedLink>
  );
}

/** S4-02A: a pre-owned machine on Vending Trader. */
export function UsedMachineCard({ p, event, unlock }: Pick<MachineCardProps, "p" | "event" | "unlock">) {
  return <MachineCard p={p} event={event} base="/vending-trader" kind="used-machine" unlock={unlock} />;
}

export function SmartCoolerCard({ p, event }: { p: SmartCoolerPreview; event: string }) {
  return (
    <TrackedLink href="/smart-coolers" event={event} eventProps={{ kind: "smart-cooler" }} className={CARD} data-testid="preview-smart-cooler">
      <Photo src={p.imageUrl} alt={p.name} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-semibold text-navy">{p.name}</h3>
        {p.specs.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {p.specs.map((s) => <Chip key={s}>{s}</Chip>)}
          </div>
        )}
      </div>
    </TrackedLink>
  );
}

export function RouteCard({ p, event }: { p: RoutePreview; event: string }) {
  return (
    <TrackedLink href={`/routes-for-sale/${p.id}`} event={event} eventProps={{ kind: "route" }} className={CARD} data-testid="preview-route">
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-semibold text-navy">{p.title}</h3>
        <Place>
          {p.state}
          {p.locations ? ` · ${p.locations} location${p.locations === 1 ? "" : "s"}` : ""}
        </Place>
        <div className="flex flex-wrap gap-1.5">
          {p.includes.map((s) => <Chip key={s} tone="green">{s}</Chip>)}
          {p.machineTypes.map((t) => <Chip key={t}>{t}</Chip>)}
        </div>
      </div>
      <Unlock label="Revenue and price with a free account" />
    </TrackedLink>
  );
}

export function LocatorCard({ p, event }: { p: LocatorOpportunityPreview; event: string }) {
  return (
    <TrackedLink href="/services/locators" event={event} eventProps={{ kind: "locator" }} className={CARD} data-testid="preview-locator">
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-semibold text-navy">{p.title}</h3>
        <Place>{p.place}</Place>
        <Chip tone="green">
          {p.locationsOpen} location{p.locationsOpen === 1 ? "" : "s"} wanted
        </Chip>
      </div>
      <Unlock label="Approved locators see contract terms" />
    </TrackedLink>
  );
}
