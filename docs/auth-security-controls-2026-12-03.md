# Durable authentication controls

## Login budgets

- PostgreSQL LoginRateLimit rows are shared by all application workers.
- Each syntactically valid login consumes a slot before user lookup or scrypt:
  10 attempts per normalized email and 100 per trusted network in 15 minutes.
  Successful logins count too; a success does not reset the shared budget.
- Database CURRENT_TIMESTAMP establishes the fixed window. Blocked requests do
  not extend it; counters saturate at limit + 1. The UI reports remaining minutes.
- Both dimensions use HMAC-SHA256 with AUTH_SECRET. No raw email, password or IP
  is stored in the new table. Ordinary successful-login audit behavior is unchanged.
- On Vercel, only a valid single x-vercel-forwarded-for address is trusted.
  Missing/invalid trusted headers fail closed. Non-Vercel development uses only
  the account budget; a different hosting platform needs an explicit trusted-IP
  adapter before claiming network-level protection there.
- Each budget uses atomic INSERT ... ON CONFLICT; network is acquired before
  account in one short transaction. Once the network is blocked, no account row
  is created, limiting arbitrary-email row growth from that network.
- Cleanup deletes at most 64 rows expired for over a day on each login. It runs
  as a separate statement before the budget transaction to avoid lock reversal.
- Database/configuration failures deny a new login with a safe error reference.
- RLS is enabled for the new table; PUBLIC, anon and authenticated receive no
  table access. Prisma must connect as the table owner or a trusted backend role
  with suitable privileges/RLS bypass, never a public API role.

Header contract: https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for

## Permanent session revocation

- User.sessionVersion defaults to 0. Existing credential-tagged sessions without
  a version remain valid only while the database version is still 0.
- New cookies carry the current version. currentUser compares it against the
  database in addition to active/archive state and the credential/permission tag.
- User updates (including branch assignment), password reset, activation changes,
  archive and role permission changes increment the version atomically. Restoring
  an earlier role does not restore the old version or resurrect old sessions.
- Users administration includes a confirmation-protected "Tum Oturumlari Kapat"
  action. The server independently requires users permission. Version increment
  and actor audit are in one transaction; no password or role is changed.
- Revocation takes effect at the next database-backed authorization check. It
  does not erase already rendered screens or cancel already authorized requests.
- Code rollback leaves the additive table/column in place, but old code does not
  enforce session versions. Do not roll back to an older auth build as a way to
  preserve revocation guarantees; use a forward fix or invalidate AUTH_SECRET
  under an explicit incident plan if an authentication rollback is unavoidable.

## Verification

- Unit/regression tests cover limits, trusted header rejection, hashed keys,
  malformed versions, revocation authorization and credential-change integration.
- scripts/verify-auth-postgres.ts runs against a separately installed PGlite
  engine in memory, never production. It exercises the actual migration and SQL:
  default values, RLS/anon grants, 30 queued account attempts, 110 queued network
  attempts, expiry reset, bounded cleanup, concurrent increments and rollback.
- This single-engine queue test is not a full multi-connection Supabase load test.
- No live user's password, permissions or session is changed for verification.
- Shared budgets mitigate guessing, not all denial of service or distributed
  password spraying. Edge/WAF controls, MFA, isolated backup restoration and
  broader production RLS review remain separate tasks.
