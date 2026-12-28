/**
 * S4-01 lead follow-up queue: pure rules shared by the API route, the leads
 * page and the sales dashboard. No Supabase, no env, safe for client code.
 *
 *  - "Due" = an open lead whose next follow-up falls on or before the end of
 *    the viewer's day. Overdue = before the start of that day.
 *  - "Not yet contacted" = a lead still in status "new", never contacted, with
 *    no follow-up scheduled, created at least one business day ago.
 *  - Visibility is exactly the lead list's: elevated roles see every lead,
 *    sales managers see assigned leads, reps see their own.
 */
import { canSeeTeamAssignedLeads, isElevatedRole, type SalesRole } from "@/lib/salesRoles";

/** Statuses that end the pipeline; their follow-ups are no longer due. */
export const CLOSED_LEAD_STATUSES = ["unqualified", "lost"] as const;
/** Most leads returned per list; counts stay exact beyond it. */
export const FOLLOW_UP_LIMIT = 200;

export type LeadScope = { kind: "all" } | { kind: "assigned" } | { kind: "own"; userId: string };

/** Which leads a sales user may see. Mirrors the lead list rules exactly. */
export function leadScopeFor(user: { id: string; role: SalesRole }): LeadScope {
  if (isElevatedRole(user.role)) return { kind: "all" };
  if (canSeeTeamAssignedLeads(user.role)) return { kind: "assigned" };
  return { kind: "own", userId: user.id };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function endOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
}

function isWeekend(d: Date): boolean {
  return d.getDay() === 0 || d.getDay() === 6;
}

/** The same clock time one weekday earlier (Monday steps back to Friday). */
export function oneBusinessDayBefore(now: Date): Date {
  const d = new Date(now.getTime() - DAY_MS);
  while (isWeekend(d)) d.setTime(d.getTime() - DAY_MS);
  return d;
}

export interface FollowUpWindow {
  dayStart: string;
  dayEnd: string;
  newBefore: string;
}

/** The viewer's own day and cutoff, computed in their time zone. */
export function localFollowUpWindow(now: Date): FollowUpWindow {
  return {
    dayStart: startOfLocalDay(now).toISOString(),
    dayEnd: endOfLocalDay(now).toISOString(),
    newBefore: oneBusinessDayBefore(now).toISOString(),
  };
}

function isoOrNull(raw: string | null): string | null {
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/**
 * The window the API uses: the caller's values when they are valid dates and
 * the day is not inverted, otherwise the server's own day.
 */
export function resolveFollowUpWindow(params: URLSearchParams, now: Date): FollowUpWindow {
  const fallback = localFollowUpWindow(now);
  const dayStart = isoOrNull(params.get("day_start"));
  const dayEnd = isoOrNull(params.get("day_end"));
  const sameDay = dayStart && dayEnd && dayStart <= dayEnd;
  return {
    dayStart: sameDay ? dayStart : fallback.dayStart,
    dayEnd: sameDay ? dayEnd : fallback.dayEnd,
    newBefore: isoOrNull(params.get("new_before")) ?? fallback.newBefore,
  };
}

export function followUpQuery(window: FollowUpWindow): string {
  return new URLSearchParams({ day_start: window.dayStart, day_end: window.dayEnd, new_before: window.newBefore }).toString();
}

/** Due-list label: "Overdue · 10 Dec", "Due today". */
export function dueLabel(followUpAt: string, dayStart: Date): { text: string; overdue: boolean } {
  const at = new Date(followUpAt);
  if (at.getTime() >= dayStart.getTime()) return { text: "Due today", overdue: false };
  const date = at.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return { text: `Overdue · ${date}`, overdue: true };
}

/** `<input type="date">` value for a stored follow-up, in local time. */
export function isoToDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A follow-up date is stored as the start of that local day; empty clears it. */
export function dateInputToIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toISOString();
}

export interface FollowUpCounts {
  overdue: number;
  dueToday: number;
  notContacted: number;
}

export interface FollowUpResponse<L> {
  due: L[];
  notContacted: L[];
  counts: FollowUpCounts;
  limit: number;
}
