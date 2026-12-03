# Access hardening: 2026-12-03

## Findings and Changes

- Document archive, restore and sharing actions had no internal permission guard.
  Every exported document action now checks both documents and documents.manage
  before querying or changing records. Upload actions follow the same contract.
- Read-only document users no longer see upload/archive/share controls. UI state
  is not trusted for authorization; server checks always run independently.
- Academy media downloads previously required only academy.view and an asset ID.
  Branch users now use the same published-program/assignment scope as the list.
- Lesson progress previously could select another user's assignment in the same
  branch. Progress mutation now selects only the acting user's assignment, after
  checking access to the containing program.
- Academy lists, counts, learner statistics and assignment counts are scoped for
  branch users. User and branch assignment options are not sent without assign
  permission. General academy access is checked on the server page itself.
- Media redirects require HTTPS and actual YouTube/Vimeo domain boundaries.
- Protected file APIs check the current database-backed user and return 401/403
  instead of throwing a generic permission error. Audit evidence is filtered by
  allowed branch IDs before lookup; mismatched document branches are rejected.
- File response hardening is reused for location, audit and academy downloads.
- Anonymous branch scope requires authentication instead of returning no filter.

## Preserved Rules

- No role definitions, user assignments, route names, database models or stock
  and financial records are changed. No migration is needed.
- Existing central documents permission still allows viewing the central archive.
  It does not become an implicit document-management permission.
- Branch academy users retain access to published programs assigned to themselves
  or their own branches, matching the existing list behavior.
- currentUser already reloads active/unarchived user status and effective rights
  from the database on each request. Proxy cookie permissions remain an early
  navigation check, not final authorization for these operations.

## Verification and Limits

- Added API authorization, branch assignment scope, document action guard order,
  learner isolation, evidence scope and redirect-domain regression tests.
- Tests use synthetic users and structural query checks, not impersonated live
  branch users. They do not establish full-system authorization coverage.
- Full role/session revocation UI tests, all-module server-action review and
  fine-grained central-team document ownership rules remain separate work.
- Deployment must be verified before reporting this release live.
