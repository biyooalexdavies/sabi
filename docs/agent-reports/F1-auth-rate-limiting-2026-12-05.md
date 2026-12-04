# Agent Report: F1 IP-Based Auth Rate Limiting

- **Feature ID**: `F1` (Sign-up, login, password reset/code flows), `Q3` (Brute-force protection), `Q13` (Student-friendly error messages), `Q14` (Opaque logging & privacy)
- **Date**: 2026-12-05
- **Branches merged to `main`**:
  - Piece 1: `feat/F1-rate-limit-schema-store` (5 files)
  - Piece 2: `feat/F1-auth-rate-limit-route` (4 files)

## Approved Policy Implemented

| Action | Limit | Window | Notes |
| --- | --- | --- | --- |
| `login` | 15 requests | 15 minutes | Works alongside `Q3` 5-attempt / 15-min per-account lockout |
| `signup` | 5 requests | 1 hour | Prevents bulk account creation & SMTP abuse |
| `forgot-password` | 5 requests | 15 minutes | Covers reset link / code requests |
| `reset-password` | 10 requests | 15 minutes | Covers token / code verification submissions |
| `session-check` (`GET /api/auth`) | 60 requests | 1 minute | Prevents automated session probing |
| `logout` | Exempt | — | Ensures shared-phone users can always log out |

## Files Changed

### Piece 1 (`feat/F1-rate-limit-schema-store`)
1. `prisma/schema.prisma`: Added `AuthRateLimit` (`@@map("auth_rate_limits")`: `keyHash`, `count`, `windowStart`, `expiresAt`, `@@index([expiresAt])`).
2. `prisma/migrations/20261205003500_add_auth_rate_limits/migration.sql`: Created PostgreSQL DDL for `"auth_rate_limits"` and generated Prisma Client (`v7.10.1`).
3. `src/server/logger.ts`: Added `"auth.rate_limited"` to `LogEventName` and `ALLOWED_EVENTS` (opaque identifiers only, `Q14`).
4. `src/server/rate-limit.ts`: Implemented `extractClientIp` (`x-vercel-forwarded-for`, `x-real-ip`, `x-forwarded-for`), `hashRateLimitKey` (`HMAC-SHA256` with `AUTH_SECRET`, zero raw IP persistence), atomic PostgreSQL upsert via Prisma `$queryRaw` with graceful in-memory fallback, and `checkAuthRateLimit`.
5. `tests/unit/F1-rate-limit.test.ts`: Added 3 unit tests verifying per-action IP quotas, window expiration via fake clock, IP extraction precedence, HMAC key hashing, and zero raw IP logging (`Q14`).

### Piece 2 (`feat/F1-auth-rate-limit-route`)
1. `src/app/api/auth/route.ts`: Enforced `checkAuthRateLimit` on `GET /api/auth` (`session-check`) and `POST /api/auth` (`signup`, `login`, `forgot-password`, `reset-password`), returning HTTP `429` with `Retry-After` and `Q13` plain-English messages while keeping `logout` exempt.
2. `playwright.config.ts`: Set `SABI_DISABLE_RATE_LIMIT: "true"` in Playwright `webServer.env` (never active when `NODE_ENV === "production"`).
3. `tests/unit/F1-auth-route-rate-limit.test.ts`: Added 3 route-level tests verifying HTTP `429`, `Retry-After`, `reset-password`, `GET /api/auth`, and `logout` exemption.
4. `docs/agent-reports/F1-auth-rate-limiting-2026-12-05.md`: Saved agent report.

## Commands Run and Results

- `pnpm prisma generate`: **PASS** (`v7.10.1`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (6 test files passed, 18 unit tests passed)
- `pnpm build`: **PASS**
- `pnpm test:e2e`: **PASS** (46 passed across Chromium and Mobile Chrome)

## "Done when" Clauses (`F1`, `Q3`, `Q13`, `Q14`)

| Clause | Result |
| --- | --- |
| Every auth form action (`signup`, `login`, `forgot-password`, `reset-password`) and `GET /api/auth` is rate-limited by client IP | **Yes** |
| Blocked requests return HTTP `429` with `Retry-After` and a `Q13` student-friendly message | **Yes** |
| PostgreSQL persistence uses atomic `INSERT ... ON CONFLICT DO UPDATE` with HMAC-SHA256 hashed IP keys | **Yes** |
| Raw IP addresses never appear in PostgreSQL rows or `Q14` logs | **Yes** |

## Applying the Migration Locally (Owner Action)

Per `AGENTS.md 4.3`, run the following command in your terminal to create the `auth_rate_limits` table in your local `sabi` PostgreSQL database (and any previously unapplied migrations):

```bash
pnpm prisma migrate deploy
```

