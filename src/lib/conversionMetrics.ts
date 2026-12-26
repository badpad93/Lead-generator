import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * ANA-01: conversion measurement from data the platform already stores.
 * Read-only aggregates for admins; no personal data leaves this module.
 *
 *  - registrations by account type, and how many verified their email
 *  - locator applications by review state
 *  - CRM leads by source, and by first-touch channel (from the
 *    attribution summary that signup / request / financing leads carry)
 */

export interface ConversionReport {
  days: number;
  since: string;
  registrations: { total: number; verified: number; byRole: Record<string, number> };
  locators: Record<string, number>;
  leads: { total: number; bySource: Record<string, number>; byChannel: Record<string, number> };
}

const ROW_CAP = 5000;

function bump(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

/** First-touch channel from lead notes: utm_source, else referrer host, else "unknown". */
export function channelFromNotes(notes: string | null | undefined): string {
  const text = notes ?? "";
  const utm = /utm_source=([^\s·]+)/.exec(text)?.[1];
  if (utm) return utm.toLowerCase();
  const ref = /referrer=([^\s·]+)/.exec(text)?.[1];
  return ref ? ref.toLowerCase() : "unknown";
}

interface ProfileRow { role: string | null; email_verified: boolean | null; locator_status: string | null }
interface LeadRow { source: string | null; notes: string | null }

export function summarize(days: number, since: string, profiles: ProfileRow[], leads: LeadRow[]): ConversionReport {
  const report: ConversionReport = {
    days, since,
    registrations: { total: profiles.length, verified: 0, byRole: {} },
    locators: {},
    leads: { total: leads.length, bySource: {}, byChannel: {} },
  };
  for (const p of profiles) {
    bump(report.registrations.byRole, p.role ?? "unknown");
    if (p.email_verified) report.registrations.verified += 1;
    if (p.role === "locator") bump(report.locators, p.locator_status ?? "pending_approval");
  }
  for (const l of leads) {
    bump(report.leads.bySource, l.source ?? "unknown");
    bump(report.leads.byChannel, channelFromNotes(l.notes));
  }
  return report;
}

export function clampDays(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : 30;
}

export async function conversionReport(days: number, now = new Date()): Promise<ConversionReport> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const [{ data: profiles }, { data: leads }] = await Promise.all([
    supabaseAdmin.from("profiles").select("role, email_verified, locator_status").gte("created_at", since).limit(ROW_CAP),
    supabaseAdmin.from("sales_leads").select("source, notes").gte("created_at", since).limit(ROW_CAP),
  ]);
  return summarize(days, since, (profiles ?? []) as ProfileRow[], (leads ?? []) as LeadRow[]);
}
