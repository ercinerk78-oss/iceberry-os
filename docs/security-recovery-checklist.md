# Security and Recovery Gate

Status: preparation only. Production backups and restore capability are NOT verified.

## Before a production change

- Record the current production deployment, commit and migration status.
- Confirm the Supabase project and its backup retention in the dashboard.
- Confirm the timestamp of the latest successful backup and whether PITR is available.
- Export a database backup through an approved secure channel when required. Never paste credentials into chat, command output or Git.
- Keep backups outside this repository, encrypted and accessible only to authorized operators.
- Back up document objects separately: a database backup contains references, not Blob file contents.
- Restore a backup into an isolated PostgreSQL project, never over production.
- Disable integrations, scheduled jobs and outbound messages in the restored environment.
- Verify users, role permissions, orders, stock balances, movements, receipts and document downloads.
- Record backup timestamp, restore duration, verification results and the responsible operator without secrets or customer data.

## Permission change gate

- A missing role permission list retains the role defaults; an explicit empty list grants nothing.
- Explicit permission lists must not silently regain default permissions.
- Branch users remain restricted even when custom permissions are assigned.
- Verify manager access and warehouse access with real authorized test accounts before release.
- Existing session tokens contain permission snapshots. Re-login refreshes them; live server actions use current database permissions.
- Test role revocation against both page access and direct server operations. Session-wide revocation remains a separate hardening task.

## Documents gate

- Inventory public Blob URLs and all consumers before changing storage visibility.
- Test private upload, authorized download, unauthorized denial and existing-file migration in an isolated environment.
- Do not delete public objects until replacements and database references have been verified.
- Record-level authorization must cover download routes as well as lists.

## Rollback

- Prefer redeploying the last verified application for code-only failures.
- An application rollback does not reverse database migrations or recover lost data.
- Do not restore a production database without an explicit incident plan and authorization.
- Reconcile transactions received after the backup timestamp before resuming operations.

## Evidence still required

- Production backup timestamp and retention.
- Successful isolated database restore and independent document backup.
- Production RLS/policy review and cloud account MFA/access review.
- Authorized role smoke tests and private-document migration validation.
