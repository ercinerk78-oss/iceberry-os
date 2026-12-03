# Browser response hardening

- Global nosniff prevents browsers guessing executable content types.
- SAMEORIGIN blocks framing OS responses from unrelated origins while retaining
  the academy's same-origin PDF frames. It does not block outgoing video frames.
- strict-origin-when-cross-origin limits referrer details sent to external sites.
- X-Powered-By is disabled; this is information reduction, not access control.
- No global CSP, camera restriction, CORS change or cache policy was introduced.
  Private download handlers retain their stricter CSP and no-referrer headers.
- No database, roles, uploads, order quantities or stock behavior changed.
- Full nonce-based CSP, login rate limiting, session revocation and recovery
  drills remain separate work. These headers do not replace those controls.
