"use client";

import { EXPERIENCE_V2 } from "@/lib/experience/flag";
import PersonalHome from "./home/PersonalHome";
import LegacyDashboard from "./LegacyDashboard";

/**
 * Sprint 2: the personalized home, with the previous dashboard kept
 * behind the NEXT_PUBLIC_EXPERIENCE_V2=off kill switch.
 */
export default function DashboardPage() {
  return EXPERIENCE_V2 ? <PersonalHome /> : <LegacyDashboard />;
}
