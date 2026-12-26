# Local end-to-end workflow tests

Playwright drives the real Next.js app against `mock-backend/`, an in-memory stand-in for Supabase auth, database (PostgREST subset) and storage, seeded with synthetic personas from `fixtures/personas.mjs` (all `@example.test`).

```bash
pnpm e2e:build   # production build pointed at the local mock (never a real project)
pnpm e2e         # starts the mock + app on 127.0.0.1 and runs e2e/specs
```

Safety:
- The server runs with `NODE_OPTIONS=--import ./e2e/guard-network.mjs`. Any DNS lookup other than localhost fails, so payment, email, QuickBooks, maps and production databases are unreachable.
- Every browser request to a non-local host is aborted (`support.ts`).
- No provider keys are set. Emails the app asks auth to send are captured in the mock outbox (`/__mock/outbox`), never delivered.
- Every test starts from a fresh seed (`/__mock/reset`).

Personas: guest, new operator (incomplete profile), established operator, pending / approved / rejected locator, coffee customer, supplier contact, sales representative, director of sales, administrator.

Adding a flow: put a spec in `specs/`, sign in with `signIn(page, "<persona>")` or call APIs with `tokenFor(request, "<persona>")`, and assert stored state with `mockState(request, "<table>")`. If the app calls a table or auth endpoint the mock does not emulate, extend `mock-backend/` rather than reaching any real service.
