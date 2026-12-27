/**
 * Which hero video a visitor's device should download, if any. The poster
 * image always shows first; the clip is decorative, so it is skipped for
 * reduced motion, Data Saver and very slow connections, and phones get a
 * 960px encode (about a quarter of the full-size file). Pure module.
 */

export type HeroVideoChoice = "none" | "mobile" | "full";

export interface HeroVideoContext {
  reducedMotion: boolean;
  /** navigator.connection.saveData, when the browser reports it. */
  saveData?: boolean;
  /** navigator.connection.effectiveType, when the browser reports it. */
  effectiveType?: string;
  /** Viewport narrower than the md breakpoint. */
  narrow: boolean;
}

const SLOW_CONNECTIONS = new Set(["slow-2g", "2g"]);

export function chooseHeroVideo(ctx: HeroVideoContext): HeroVideoChoice {
  if (ctx.reducedMotion || ctx.saveData) return "none";
  if (ctx.effectiveType && SLOW_CONNECTIONS.has(ctx.effectiveType)) return "none";
  return ctx.narrow ? "mobile" : "full";
}

export const HERO_POSTER = "/videos/smart-coolers-hero-poster.jpg";

export const HERO_SOURCES: Record<Exclude<HeroVideoChoice, "none">, Array<{ src: string; type: string }>> = {
  mobile: [
    { src: "/videos/smart-coolers-hero-mobile.webm", type: "video/webm" },
    { src: "/videos/smart-coolers-hero-mobile.mp4", type: "video/mp4" },
  ],
  full: [
    { src: "/videos/smart-coolers-hero.webm", type: "video/webm" },
    { src: "/videos/smart-coolers-hero.mp4", type: "video/mp4" },
  ],
};
