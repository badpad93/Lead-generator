import { describe, expect, it } from "vitest";
import { fabVisibleAfterScroll, isTextEntry } from "./chrome";
import { chooseHeroVideo, HERO_SOURCES } from "@/lib/media/heroVideo";

describe("floating financing button on phones", () => {
  it("steps aside while scrolling down and returns on scroll up or near the top", () => {
    expect(fabVisibleAfterScroll(0, 60, true), "near the top").toBe(true);
    expect(fabVisibleAfterScroll(300, 360, true), "scrolling down").toBe(false);
    expect(fabVisibleAfterScroll(360, 300, false), "scrolling up").toBe(true);
    expect(fabVisibleAfterScroll(400, 404, false), "jitter keeps state").toBe(false);
    expect(fabVisibleAfterScroll(900, 100, false), "back near the top").toBe(true);
  });

  it("hides only for fields that open a keyboard", () => {
    const el = (tagName: string, type?: string) => ({ tagName, type, isContentEditable: false }) as unknown as Element;
    for (const [tag, type] of [["INPUT", "text"], ["INPUT", "email"], ["INPUT", undefined], ["TEXTAREA"], ["SELECT"]] as const) {
      expect(isTextEntry(el(tag, type)), `${tag} ${type}`).toBe(true);
    }
    for (const [tag, type] of [["INPUT", "checkbox"], ["INPUT", "submit"], ["BUTTON"], ["A"]] as const) {
      expect(isTextEntry(el(tag, type)), `${tag} ${type}`).toBe(false);
    }
    expect(isTextEntry(null)).toBe(false);
  });
});

describe("hero video loading", () => {
  const base = { reducedMotion: false, narrow: false };
  it("phones get the small encode and desktops the full one", () => {
    expect(chooseHeroVideo({ ...base, narrow: true })).toBe("mobile");
    expect(chooseHeroVideo(base)).toBe("full");
    expect(HERO_SOURCES.mobile.every((s) => s.src.includes("-mobile."))).toBe(true);
  });

  it("downloads nothing for reduced motion, Data Saver or 2G", () => {
    expect(chooseHeroVideo({ ...base, reducedMotion: true })).toBe("none");
    expect(chooseHeroVideo({ ...base, narrow: true, saveData: true })).toBe("none");
    expect(chooseHeroVideo({ ...base, effectiveType: "2g" })).toBe("none");
    expect(chooseHeroVideo({ ...base, effectiveType: "4g" })).toBe("full");
  });
});
