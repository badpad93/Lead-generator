import type { NextRequest } from "next/server";
import { finishProviderFlow } from "@/lib/registration/socialRegistration";

/** S4-01E: Google returns here (redirect URI: ${NEXT_PUBLIC_APP_URL}/api/auth/google/callback). */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return finishProviderFlow(req, "google");
}
