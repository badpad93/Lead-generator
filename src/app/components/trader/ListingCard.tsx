import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ImageOff, MapPin, Truck } from "lucide-react";
import { listingHref, type TraderFilters } from "@/lib/vendingTrader/filters";
import { formatPrice, listedAgo, type TraderCard } from "@/lib/vendingTrader/listing";

/**
 * A pre-owned machine for signed-in buyers: the facts a buyer compares,
 * from the allowlisted card shape. The whole card is one link.
 */

/** Same 4:3 frame with or without a photo, so a grid of cards lines up. */
export function MachinePhoto({ src, alt, sizes, priority = false }: { src: string | null; alt: string; sizes: string; priority?: boolean }) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-navy-50">
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-500" data-testid="no-photo">
          <ImageOff className="h-7 w-7" aria-hidden="true" />
          <span className="text-sm">No photo provided</span>
        </div>
      )}
    </div>
  );
}

export default function ListingCard({ item, filters, priority = false }: { item: TraderCard; filters?: TraderFilters; priority?: boolean }) {
  const age = listedAgo(item.listedAt);
  const named = item.makeModel && item.makeModel !== item.title;
  return (
    <Link
      href={listingHref(item.id, filters)}
      prefetch={false}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
      data-testid="trader-card"
    >
      <MachinePhoto src={item.imageUrl} alt={item.title} sizes="(min-width: 1280px) 288px, (min-width: 640px) 45vw, 92vw" priority={priority} />
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xl font-bold text-navy">{formatPrice(item.price)}</p>
        <h3 className="mt-1 line-clamp-2 break-words font-semibold text-navy">{item.title}</h3>
        {named && <p className="mt-0.5 truncate text-sm text-gray-600">{item.makeModel}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium">
          {item.condition && <span className="rounded-full bg-green-50 px-2.5 py-1 text-green-dark">{item.condition.label}</span>}
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-700">{item.category}</span>
        </div>
        <div className="mb-4 mt-3 space-y-1 text-sm text-gray-600">
          <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{item.place}</span></p>
          {item.delivery && <p className="flex items-center gap-1.5"><Truck className="h-4 w-4 shrink-0" aria-hidden="true" />Seller offers delivery</p>}
        </div>
        <p className="mt-auto flex items-center justify-between gap-2 border-t border-gray-100 pt-3 text-sm">
          <span className="text-gray-500">{age}</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-green-dark group-hover:underline">View Machine <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
        </p>
      </div>
    </Link>
  );
}
