import type { NextRequest } from "next/server";
import { finishProviderFlow } from "@/lib/registration/socialRegistration";

/** S4-01E: Microsoft returns here (redirect URI: ${NEXT_PUBLIC_APP_URL}/api/auth/microsoft/callback). */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return finishProviderFlow(req, "microsoft");
}
