/**
 * Phase 0A — OPS-01. Next.js calls onRequestError for every uncaught
 * error in route handlers, server components, server actions and the
 * proxy, so no server failure is silent.
 */
import { reportError } from "@/lib/monitoring";

export function register(): void {
  // No SDK to initialise: monitoring is provider-neutral (see src/lib/monitoring).
}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routePath: string; routeType: string },
): Promise<void> {
  await reportError({
    source: "request",
    message: "uncaught server error",
    error,
    // Path without query string (queries can carry tokens).
    context: {
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
      routeType: context.routeType,
    },
  });
}
