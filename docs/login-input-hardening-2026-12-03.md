# Login input hardening

- Login validates email length (254) and password length (1024) before database
  lookup and password derivation. Passwords are never trimmed or truncated.
- User creation, editing and password reset share the password length ceiling.
- Password storage retains the existing random-salt scrypt format and parameters.
- Verification accepts only the exact generated salt/hash structure; missing or
  malformed records run dummy scrypt work and return false, rather than accepting
  trailing components or truncated hex data.
- Login also derives a dummy password for unknown accounts. This reduces one
  obvious account-enumeration timing difference, not all timing side channels.
- No real password, role or session was changed for testing. No migration.

## Limits

This is not rate limiting or comprehensive denial-of-service protection. Shared
durable throttling and a production recovery drill remain outstanding. Next's
existing upload/server-action body limit is not changed because other workflows
upload larger documents. Rare existing passwords longer than 1024 characters
require an administrator-assisted reset; there is no silent truncation fallback.
