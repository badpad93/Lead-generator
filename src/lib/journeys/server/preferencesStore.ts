/**
 * Server-only: read and change a customer's journey preferences.
 *
 * Writes are owner-scoped (the caller passes the authenticated user's id),
 * validated by the pure reducer, and saved with optimistic concurrency:
 * an update only applies WHERE version = <the version read>, otherwise the
 * change is re-applied to the fresh row (a few attempts). The table is
 * separate from authorization; nothing here changes a role or approval.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  applyPreferenceAction, EMPTY_PREFERENCES, preferencesFromRow, preferencesToRow, type JourneyPreferences, type PreferenceAction,
} from "../preferences";

const TABLE = "customer_journey_preferences";
const COLUMNS = "active_goals, primary_goal, retired_goals, acknowledged, skipped, checklist_dismissed_at, personalization_skipped_at, goals_updated_at, version, updated_at";
const ATTEMPTS = 3;

export interface StoredPreferences {
  /** Null when the customer has never saved preferences. */
  prefs: JourneyPreferences | null;
  /** False when the table cannot be read (e.g. migration not yet applied). */
  available: boolean;
  updatedAt: string | null;
}

export async function loadPreferences(userId: string): Promise<StoredPreferences> {
  try {
    const { data, error } = await supabaseAdmin.from(TABLE).select(COLUMNS).eq("user_id", userId).limit(1);
    if (error) return { prefs: null, available: false, updatedAt: null };
    const row = (Array.isArray(data) ? data[0] : null) as Record<string, unknown> | null | undefined;
    return { prefs: preferencesFromRow(row ?? null), available: true, updatedAt: typeof row?.updated_at === "string" ? row.updated_at : null };
  } catch {
    return { prefs: null, available: false, updatedAt: null };
  }
}

export type SaveResult =
  | { ok: true; prefs: JourneyPreferences }
  | { ok: false; status: 400 | 409 | 503; error: string };

const UNAVAILABLE: SaveResult = { ok: false, status: 503, error: "Saving goals is temporarily unavailable. Please try again later." };

/** Insert the first row, or update the row at the version we read. True when written. */
async function write(userId: string, next: JourneyPreferences, readVersion: number): Promise<boolean | "error"> {
  const row = preferencesToRow(next);
  if (readVersion === 0) {
    const { error } = await supabaseAdmin.from(TABLE).insert({ user_id: userId, ...row, version: 1 });
    if (!error) return true;
    return (error as { code?: string }).code === "23505" ? false : "error";
  }
  const { data, error } = await supabaseAdmin.from(TABLE).update({ ...row, version: readVersion + 1 }).eq("user_id", userId).eq("version", readVersion).select("version");
  if (error) return "error";
  return Array.isArray(data) && data.length > 0;
}

export async function savePreferenceAction(userId: string, action: PreferenceAction, now = new Date().toISOString()): Promise<SaveResult> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const current = await loadPreferences(userId);
    if (!current.available) return UNAVAILABLE;
    const base = current.prefs ?? EMPTY_PREFERENCES;
    const applied = applyPreferenceAction(base, action, now);
    if (!applied.ok) return { ok: false, status: 400, error: applied.error };
    const written = await write(userId, applied.prefs, base.version);
    if (written === "error") return UNAVAILABLE;
    if (written) return { ok: true, prefs: { ...applied.prefs, version: base.version + 1 } };
  }
  return { ok: false, status: 409, error: "Your goals changed in another window. Refresh and try again." };
}
