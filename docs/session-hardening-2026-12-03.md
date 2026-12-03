# Credential-bound sessions

## Scope

- New signed sessions include a keyed HMAC of user ID, password hash, role and
  normalized effective permissions. Neither the password nor its stored hash is
  placed in the cookie, returned user object or logs.
- Server currentUser reads the active, unarchived database user and compares the
  credential tag before returning authorization information.
- A password reset invalidates previously issued sessions on their next server
  authorization check. Changed roles or effective permissions require login.
- Existing cookies without a tag require one new login after this release.
- Cookie lifetime, remember-me behavior, routes and role defaults are unchanged.
- No migration or new external service is required.

## Limits and next steps

- This is not a persisted session registry or per-device logout feature.
- Restoring an identical role/permission snapshot can make its old tag match
  again until expiry, unless the password also changed. Permanent administrative
  revocation needs a persisted session version or revocation timestamp.
- Proxy remains an early signed-cookie navigation check. Database-backed server
  guards enforce credential changes; a preloaded browser screen is not erased.
- Deactivation/archive is rejected by the existing current-user query. Reactivating
  an account does not permanently revoke old cookies without a password reset.
- Shared, durable login throttling is still outstanding. No process-local counter
  was added because separate Vercel workers would not share it.
- Automated tests use synthetic credentials; no production password was reset and
  no real user's role was changed for testing.
