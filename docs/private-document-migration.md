# Private Document Storage Migration

Status (2026-12-01): a separate private store is connected to production. The production runtime check passed private upload, authenticated read, SHA-256 equality, anonymous denial (403), scoped upload authorization and removal of the temporary check object. New uploads are enabled through BLOB_PRIVATE_STORE_ID in the activation deployment. Existing public files have NOT been migrated and their URLs have NOT been revoked.

## Configuration

`BLOB_PRIVATE_STORE_ID` is a server-only Vercel private Blob store identifier (not a token).
When absent, current public server uploads keep working. When valid and present, server uploads use the private store and private reads use authenticated SDK requests with caching disabled.
Malformed values fail rather than silently creating public files. Private reads and deletes reject URLs belonging to another store.
Existing public reads continue without sending authentication credentials to their URLs.

Location browser uploads select private access when `BLOB_PRIVATE_STORE_ID` is set. Their handler issues short-lived, put-only, single-path signed upload authorization through the server SDK using the project connection. No static private read-write key is required or sent to the browser. Missing provider permissions reject the upload rather than using a public fallback.

`BLOB_PRIVATE_CANDIDATE_STORE_ID` configures a test target without activating new private uploads. The settings/users-protected `/settings/storage` page tests upload, authenticated read, SHA-256 equality, anonymous denial, scoped upload authorization and cleanup using customer-free temporary data.

## Do not enable until these gates pass

1. Create a private store in the existing team and authorize the application through the supported Vercel store connection. Do not replace the legacy public store connection or expose credentials in chat/Git/logs.
2. Verify location client uploads and presigned upload handling against the private store. Test permission denial, short-lived scoped authorization and an actual upload.
3. Inventory Document, AcademyMediaAsset and all other file-path references. Compare with the Blob object inventory; do not assume every object is a Document row.
4. Copy files without deleting the originals. Record source URL, destination URL, byte size and SHA-256 in a protected migration manifest outside Git.
5. Verify each private object and authenticated application download. Test PDF/image preview, academy playback, branch authorization, revoked permissions and anonymous denial in an isolated environment.
6. Update database references transactionally with a check that the old reference is unchanged. Preserve the original references for rollback. Do not alter stock, invoices or other business records.
7. Retest all affected screens before activating private uploads in production.
8. Revoke old public objects only after migration verification and explicit approval. This is destructive and is not performed by compatibility code.

## Recovery

The administrator page inventories every object in the legacy public store, including unreferenced and archived files. Migration batches copy at most three objects, verify bounded reads and SHA-256, verify anonymous denial, write a private recovery manifest, then compare-and-update references in a per-object database transaction. Audit entries record the manifest and source identifier. Reruns reuse verified deterministic private copies. Old public copies are retained; this tool has no delete operation.

Before deleting originals, restore old references and old upload settings to roll back. After deletion, recovery requires an independent object backup; a Supabase database backup alone does not contain Blob bytes.

## Outstanding checks

- Re-run the production settings diagnostic after deployment. A provider connectivity check does not replace per-module upload/preview and role-access tests.
- A blank embedded browser PDF view is not evidence of a valid or broken PDF response. Verify in an actual PDF-capable browser and compare response bytes.
- Record-level authorization and retention must be reviewed for every media route, not just the document list.
