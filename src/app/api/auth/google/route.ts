import type { NextRequest } from "next/server";
import { startProviderFlow } from "@/lib/registration/socialRegistration";

/** S4-01E: start the server-controlled Google flow (?mode=register|login). */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return startProviderFlow(req, "google");
}
