import Image from "next/image";
import HeroVideo from "@/app/components/experience/HeroVideo";
import { HERO_POSTER } from "@/lib/media/heroVideo";

/**
 * The animated hero banner from /smart-coolers: a looping, muted background
 * video under a dark gradient overlay. Reusable so other surfaces (e.g. the
 * dashboard welcome header) can share the same animated treatment. Render
 * light-colored content as children.
 */
export default function AnimatedHeroBanner({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`relative overflow-hidden bg-black-primary ${className ?? ""}`}>
      <div className="absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-br from-gray-900 via-black-primary to-gray-950" />
        <Image src={HERO_POSTER} alt="" fill sizes="100vw" className="object-cover opacity-70" />
        <HeroVideo className="h-full w-full object-cover opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-r from-black-primary/90 via-black-primary/60 to-black-primary/30" />
      </div>
      <div className="relative">{children}</div>
    </section>
  );
}
