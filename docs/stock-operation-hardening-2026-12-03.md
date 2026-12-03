# Stock operation hardening: 2026-12-03

## Findings

- Approval, cancellation and shipment already acquired the franchise order row
  lock, but barcode picking, manual override and warehouse confirmation did not.
  A concurrent operation could read old quantities or overwrite shipment state.
- Manual preparation updated item IDs without verifying their parent order,
  current stage or quantities, and could retain an old shipping approval.
- Warehouse queue changes could regress an already shipped order.
- Receipt remaining-quantity comparison rejects many stale requests, but is not
  a persistent submission identity (notably zero-acceptance and retry cases).

## Changes

- All picking operations acquire the same order row lock before reading data.
- Preparation checks item ownership, duplicate IDs, finite/nonnegative quantities,
  ordered limits and eligible stages before any item update.
- Preparation edits clear readyToShipAt/packedAt, requiring warehouse reapproval.
- Repeated ready confirmation returns the existing ready order.
- Late queue requests never move advanced orders backwards.
- Cancellation does not release reservations belonging to partially shipped
  orders; fully shipped/delivered orders remain unchanged.
- Receipt, approval, cancellation and shipment stock locks use product order to
  reduce cross-order deadlock risk.
- Receipt pages issue a server-generated UUID. The receipt primary key stores
  this submission identity; the existing manual externalDocumentId field stores
  a payload/user fingerprint. No schema migration or unique-index addition is needed.
- Under the purchase-order lock, exact receipt retries return the existing receipt
  before status/stale-quantity checks. Changed payloads or users are rejected.
- The primary-key constraint also prevents cross-order token reuse from committing
  another stock entry. Historical receipts and existing IDs are unchanged.
- Stock helpers reject non-finite quantities before database changes.

## Preserved Behavior

- Overdelivery, underdelivery, lot entry, decimal base units and explicit final
  delivery closure remain supported. Physical stock changes only on acceptance
  and actual shipment, not approval or preparation.
- No production stock, receipt or shipment was created for testing.
- Unpublished Ticimax synchronization and invoice-timing changes are excluded.
- Existing production invoice prerequisites remain in place.

## Verification Limits

- Tests exercise actual receipt, approval, preparation, shipment and cancellation
  code against synthetic Prisma delegates with transaction-held lock simulation.
- Covered: parallel approval/receipt/shipment, receipt retry and payload mismatch,
  partial receipt and shipment, cancellation race, preparation-versus-shipment,
  foreign items, duplicate/negative/excessive quantities and stale queue requests.
- The fixture is not PostgreSQL and does not prove database rollback/deadlock
  semantics. A separate PostgreSQL concurrency/rollback run remains outstanding;
  no local PostgreSQL or Docker test server was available.
- Old open receipt tabs must be refreshed to obtain the new submission identity.
- Deployment and non-mutating smoke checks must pass before reporting live.
