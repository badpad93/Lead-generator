"use client";

import Image from "next/image";
import { useRef, useState, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { MachinePhoto } from "@/app/components/trader/ListingCard";

/**
 * Listing photos: thumbnails, swipe on touch screens, arrow keys and an
 * enlarged view (a native modal dialog). Large photos load one at a time.
 */
const SWIPE_PX = 40;
const ROUND = "absolute top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy shadow hover:bg-white";

function Arrows({ onStep }: { onStep: (by: number) => void }) {
  return (
    <>
      <button type="button" onClick={() => onStep(-1)} className={`${ROUND} left-3`} aria-label="Previous photo"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
      <button type="button" onClick={() => onStep(1)} className={`${ROUND} right-3`} aria-label="Next photo"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
    </>
  );
}

function Thumbs({ images, at, onPick }: { images: string[]; at: number; onPick: (i: number) => void }) {
  return (
    <ul className="mt-3 flex gap-2 overflow-x-auto p-1" aria-label="Photos">
      {images.map((src, i) => (
        <li key={src} className="shrink-0">
          <button type="button" onClick={() => onPick(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === at} className={`relative block h-16 w-20 overflow-hidden rounded-lg ring-2 ${i === at ? "ring-green-primary" : "ring-transparent hover:ring-gray-300"}`}>
            <Image src={src} alt="" fill sizes="80px" className="object-cover" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Gallery({ images, title }: { images: string[]; title: string }) {
  const [at, setAt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef(0);
  if (images.length === 0) return <div className="overflow-hidden rounded-2xl border border-gray-200"><MachinePhoto src={null} alt="" sizes="100vw" /></div>;

  const many = images.length > 1;
  const step = (by: number) => setAt((i) => (i + by + images.length) % images.length);
  const swipe = {
    onTouchStart: (e: TouchEvent) => { touch.current = e.touches[0].clientX; },
    onTouchEnd: (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - touch.current;
      if (many && Math.abs(dx) > SWIPE_PX) step(dx < 0 ? 1 : -1);
    },
  };
  const alt = many ? `${title}, photo ${at + 1} of ${images.length}` : title;
  return (
    <div data-testid="gallery">
      <div className="relative overflow-hidden rounded-2xl border border-gray-200" {...swipe}>
        <button type="button" onClick={() => dialog.current?.showModal()} className="block w-full cursor-zoom-in" aria-label="Enlarge photo">
          <MachinePhoto src={images[at]} alt={alt} sizes="(min-width: 1024px) 720px, 100vw" priority />
        </button>
        {many && <Arrows onStep={step} />}
        <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-navy/80 px-3 py-1 text-xs font-medium text-white">
          <Expand className="h-3.5 w-3.5" aria-hidden="true" />
          {at + 1} / {images.length}
        </span>
      </div>
      {many && <Thumbs images={images} at={at} onPick={setAt} />}
      <dialog
        ref={dialog}
        aria-label={`Photos of ${title}`}
        onKeyDown={(e) => { if (many && e.key === "ArrowRight") step(1); if (many && e.key === "ArrowLeft") step(-1); }}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-navy p-0"
        data-testid="lightbox"
      >
        <div className="relative h-full w-full" {...swipe}>
          <Image src={images[at]} alt={alt} fill sizes="100vw" className="object-contain" />
          {many && <Arrows onStep={step} />}
          <button type="button" onClick={() => dialog.current?.close()} className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy" aria-label="Close photo"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </dialog>
    </div>
  );
}
