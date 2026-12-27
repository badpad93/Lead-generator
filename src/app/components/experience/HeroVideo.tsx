"use client";

import { useEffect, useRef, useState } from "react";
import { chooseHeroVideo, HERO_POSTER, HERO_SOURCES, type HeroVideoChoice } from "@/lib/media/heroVideo";

/**
 * Decorative autoplay clip (muted, looping, no controls) layered over its
 * poster. Nothing downloads until the element is close to the viewport, and
 * the device decides the file (see chooseHeroVideo). Place it inside a
 * positioned container that already shows the poster.
 */
type Connection = { saveData?: boolean; effectiveType?: string };

function deviceChoice(): HeroVideoChoice {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return chooseHeroVideo({
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    saveData: connection?.saveData,
    effectiveType: connection?.effectiveType,
    narrow: window.matchMedia("(max-width: 767px)").matches,
  });
}

export default function HeroVideo({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState<HeroVideoChoice>("none");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const decide = () => setChoice(deviceChoice());
    if (typeof IntersectionObserver === "undefined") {
      decide();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        decide();
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="absolute inset-0" aria-hidden="true">
      {choice !== "none" && (
        <video key={choice} className={className} autoPlay muted loop playsInline preload="auto" poster={HERO_POSTER} data-variant={choice}>
          {HERO_SOURCES[choice].map((s) => (
            <source key={s.src} src={s.src} type={s.type} />
          ))}
        </video>
      )}
    </div>
  );
}
