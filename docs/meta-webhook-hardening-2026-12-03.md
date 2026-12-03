# Meta webhook signature gate

- Missing or whitespace-only META_APP_SECRET never validates a request, even
  when META_INTEGRATION_ENABLED is false.
- POST rejects missing configuration with 503 and an invalid or absent HMAC
  signature with 401 before scheduling background work or persisting a payload.
- Valid signatures still use the existing lead processing and retry path.
- GET verification, lead matching, Graph API requests and stock are unchanged.
- Production variable names include META_APP_SECRET; its value was not read.
  Presence alone does not prove that it matches the sending Meta application.
- Tests cover both enabled values, blank secrets, malformed signatures, body
  tampering, valid HMAC and early route rejection without background processing.

## Deferred integration work

The existing service still processes signed events when the integration flag is
false. Changing that behavior requires confirming the intended production flag
and replaying pending events safely. The legacy GET verify-token fallback and
durable background retry guarantees also need a separate integration review.
No real lead was submitted or modified for these tests.
