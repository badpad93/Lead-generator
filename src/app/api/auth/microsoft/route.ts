import type { NextRequest } from "next/server";
import { startProviderFlow } from "@/lib/registration/socialRegistration";

/** S4-01E: start the server-controlled Microsoft flow (?mode=register|login). */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return startProviderFlow(req, "microsoft");
}
