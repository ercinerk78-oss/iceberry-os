# Security hardening: 2026-12-03

## Scope

- Next.js and eslint-config-next: 16.2.10 -> 16.4.6.
- Blob SDK: ^2.9.0; shadcn: ^4.23.1; application Zod: ^4.6.6.
- Compatible transitive security updates without npm audit fix --force.
- No database migration, stock write, financial recalculation, or role changes.
- Unpublished Ticimax and procurement changes remain outside this release.

## Authentication

- Missing, blank, or known placeholder AUTH_SECRET never authenticates requests.
- Login reports unavailable configuration without issuing a session.
- Protected routes redirect to login instead of relying on a public fallback key.
- Existing HMAC-SHA256 token format remains compatible.
- Signature verification uses Web Crypto verification; extra token segments,
  excessive token size, expired sessions and malformed signed payloads are rejected.
- Production AUTH_SECRET presence was checked without retrieving its value.

## Verification

- Working tree: 236 tests passed; TypeScript passed; production compilation passed.
- Full ESLint: zero errors; one pre-existing internal-navigation warning in
  src/components/orders/draft-list-controls.tsx (unchanged in this release).
- npm audit after compatible updates: 41 -> 10 package findings,
  critical findings 3 -> 0. These counts describe the full working tree,
  including unpublished integration dependencies, not proven exploitable routes.

## Remaining Dependency Findings

- Prisma/config/deepmerge-ts/effect: suggested remediation requires a Prisma
  major-version migration. Evaluate separately with schema and deployment tests.
- Blob/OIDC/cli-config nested Zod: audit suggests a Blob downgrade. Do not apply
  automatically because production private storage relies on current OIDC APIs.
- ExcelJS/uuid: audit suggests an ExcelJS downgrade. Evaluate the actual UUID
  usage and maintained fixes before changing spreadsheet import/export behavior.
- Remaining total: 8 high, 2 moderate, zero critical. This is not a declaration
  that the entire system is vulnerability-free.

## Next Steps

1. Verify the isolated release and deployment before reporting it live.
2. Review server-side record permissions and session revocation behavior.
3. Test concurrent order, receipt and shipment operations without production writes.
4. Exercise database and private-file restoration in a separate environment.
