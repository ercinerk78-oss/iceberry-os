# Dependency Security Review

Review date: 2026-12-25. This change updates package resolution only. It does not
modify the database schema, production records, permission rules or storage APIs.

## Applied Updates

Scoped npm overrides keep the application's direct dependencies unchanged:

| Dependency | Previous | Selected | Scope |
| --- | --- | --- | --- |
| semver | 6.3.1 / 7.8.5 | 6.3.2 / 7.8.6 | Existing 6.x / 7.x consumers |
| zod | 4.1.11 | 4.6.7 | Vercel CLI config helper only |
| effect | 3.18.4 | 3.22.6 | Prisma config helper only |
| unzipper | 0.10.14 | 0.12.5 | ExcelJS only |
| deepmerge-ts | 7.1.5 | 8.0.0 | Prisma config helper only |
| uuid | 8.3.2 | 11.1.1 | ExcelJS only |

The unzipper override is outside ExcelJS's original 0.10.x range. Its Parse
interface is exercised by a real ExcelJS streaming-writer/reader regression test
with inline strings. Buffer
import/export, formulas, Turkish strings, leading-zero SKUs and number formatting
are tested as well. Existing private-storage, presigned-upload and Excel export
tests remain required before release.

unzipper is listed in Next.js serverExternalPackages so Node.js can preserve its
lazy optional S3 import. The application does not call that integration; no AWS
SDK, stub module or runtime behavior override is added. Both native package tests
and the production bundle build are required for this packaging adjustment.

A buffer-writer-to-stream-reader fixture with shared strings encountered an
existing ExcelJS metadata-ordering error with both the original unzipper 0.10.14
and the new 0.12.5. That combination is not the application's import path, which
uses Workbook.xlsx.load. It is not reported as fixed by this maintenance change.

## Audit Results

Before: 12 affected-package entries (10 high, 2 moderate).
After initial maintenance: 5 affected-package entries (3 high, 2 moderate).
After scoped Prisma helper maintenance: 2 moderate entries; zero high entries.
After scoped Excel UUID maintenance: zero affected-package entries.
These are dependency-chain entries, not twelve or five distinct vulnerabilities.
No advisory has been suppressed and no audit exception hides remaining findings.

## Remaining Findings

### Resolved: deepmerge-ts / Prisma config / Prisma

- Advisory: https://github.com/advisories/GHSA-ggr8-5vv4-36mx
- Installed helper: deepmerge-ts 8.0.0, pinned only for @prisma/config.
- Prisma and its client remain 6.19.0. The automatic suggestion to move Prisma to
  8 is not a compatible maintenance patch and has not been applied.
- Observed use is Prisma configuration merging during CLI/build operations.
  prisma.config.ts is repository-controlled and uses environment strings, not
  objects supplied through application requests. This limits observed exposure;
  the patched helper now also handles recursive object graphs safely.
- Regression checks cover nested merging, arrays, cyclic references and loading
  the real project configuration with placeholder database URLs. Schema
  validation, Prisma 6.19.0 client generation and production build remain release
  gates. No Prisma major update, schema change or new migration is introduced.

### Resolved: uuid / ExcelJS

- Advisory: https://github.com/advisories/GHSA-w5hq-g745-h8pq
- Installed helper: uuid 11.1.1, pinned only for ExcelJS; ExcelJS remains 4.4.0.
- ExcelJS uses uuid.v4 without a caller-provided output buffer in its conditional
  formatting extension. The advisory concerns v3/v5/v6 with an output buffer.
  The vulnerable operation was not found in the application's observed use.
- The selected major retains CommonJS require and v4, both used by ExcelJS.
  A real extended icon-set workbook export exercises that integration and checks
  unique valid UUIDs in worksheet XML, followed by importing the workbook again.
  Additional regression coverage verifies invalid v3/v5/v6 output buffers throw
  without partial writes. No advisory is hidden and ExcelJS is not downgraded.

## Verification Boundaries

All regression work uses generated fixtures or mocks. A Prisma schema validation
and production build must also pass. No live database mutation, real document
upload or file deletion is performed by this maintenance review. A local build
does not by itself prove production storage credentials or database connectivity.

Verified locally:

- 466 tests passed, including Prisma config, Excel import/export and private storage checks.
- Prisma schema validation passed using a non-production placeholder URL; no
  database connection or mutation was needed.
- Production build and its TypeScript check passed.
- Lint passed with no errors and one existing warning in draft-list-controls.tsx.
- 109 server trace manifests inspected: 7 retain the external unzipper package;
  none contain the Prisma config/deepmerge-ts helpers.
- These checks were performed locally before deployment; no migration or
  production-data operation was performed during the review. Production rollout
  and live export/storage diagnostics are verified separately at release time.
