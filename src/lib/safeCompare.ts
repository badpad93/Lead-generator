import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time string equality for secrets, signatures and OAuth state.
 * Only the length can leak (comparisons of different lengths still run a
 * same-size compare so the mismatch path is not trivially faster).
 */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}
