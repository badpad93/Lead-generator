/**
 * Phase 0A — SEC-08. Only same-origin, relative paths may be used as a
 * post-login redirect target. Rejects absolute URLs, protocol-relative
 * (`//evil.example`), backslash tricks (`/\evil.example`), any scheme
 * (`javascript:`, `data:`), control characters and encoded variants of
 * those. Anything rejected falls back to `fallback`.
 */
export const DEFAULT_REDIRECT = "/dashboard";

const CONTROL_CHARS = new RegExp("[\\u0000-\\u001f\\u007f]");

function looksLikeSafePath(candidate: string): boolean {
  return (
    candidate.startsWith("/") &&
    !candidate.startsWith("//") &&
    !candidate.includes("\\") &&
    !CONTROL_CHARS.test(candidate)
  );
}

function decodeOrNull(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function sameOriginPath(raw: string): string | null {
  try {
    const url = new URL(raw, "https://same-origin.invalid");
    return url.origin === "https://same-origin.invalid" ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}

export function safeRedirectPath(
  value: string | null | undefined,
  fallback: string = DEFAULT_REDIRECT,
): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (raw.length > 2048) return fallback;
  const decoded = decodeOrNull(raw) ?? "";
  const ok = looksLikeSafePath(raw) && looksLikeSafePath(decoded);
  return (ok && sameOriginPath(raw)) || fallback;
}
