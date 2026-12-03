# Error monitoring and log privacy: 2026-12-03

## Runtime Logging

- Central error records include a fixed event name, UTC timestamp, random
  reference, allowlisted error category, Prisma code and safe classification.
- Error messages, stacks, causes, Prisma metadata, request bodies, cookies,
  authorization headers and arbitrary context fields are not serialized.
- Next.js onRequestError records the route template, method and operation only.
  It never records request.path (which may contain a query), headers or body.
- A numeric Next.js digest links the server error screen to server error logs.
- Caught order approval and receipt transaction failures expose the matching
  reference in their existing Turkish error message.
- Existing bare exception console calls across application modules now use the
  central reporter. A source regression test detects reintroduced raw exceptions.
- Logging does not write to PostgreSQL and cannot create a database-failure loop.
- No external monitoring SDK, account, log drain, outbound alert or paid service
  is added. Server events use existing Vercel runtime logs.

## Investigation

1. Obtain the displayed error reference/digest and approximate incident time.
2. In Vercel project Logs, search for that reference/digest.
3. Check event, routePattern, category, code and classification.
4. Examples: P2028=TRANSACTION_TIMEOUT; P2034=CONCURRENT_TRANSACTION;
   P2002=DUPLICATE_RECORD; P1001=DATABASE_UNAVAILABLE; P2021=SCHEMA_MISSING.
5. Do not ask staff to send passwords, connection strings or customer form bodies.

## Webhook Safety

- Parasut webhook no longer accepts messages when PARASUT_WEBHOOK_SECRET is
  absent/blank. It responds 503 (webhook_not_configured) without reading the body
  or calling financial processing. Invalid signatures respond 401.
- Valid signed events retain the existing processing flow. The existing 200
  response behavior on processing exceptions is preserved in this focused change;
  durable retry/acknowledgement policy requires a separate integration review.
- Raw Parasut payload console logging and raw exception response text are removed.
- Production variable-name inventory did not list PARASUT_WEBHOOK_SECRET during
  this check. An authorized administrator must configure the agreed secret in
  production and at the sender before Parasut webhook processing can be enabled.
  Do not send the secret in chat or generate an arbitrary unmatched sender secret.
- Meta runtime errors no longer include provider exception text or stacks.
  Required database retry payloads and verification/lead-processing calls remain
  intact; this change does not alter Meta enablement or signature semantics.

## Limits

- Existing historical Vercel/platform logs are not erased by this update.
- Framework/platform-generated logs and retention settings are separate from
  application-controlled logging. This does not certify all logs as PII-free.
- Durable integration payloads intentionally contain business data in the database
  and must continue to be protected by access and retention policy.
- Client-side reporter calls remain in the browser console; no remote browser
  error collection or alert delivery is configured.
- No deliberate production exception, invoice or stock mutation is used for QA.
