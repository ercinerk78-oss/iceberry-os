import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { removeVerifiedPublicCopy } from "./verified-public-removal";

const proof = { sourceUrl: "https://legacy.public.blob.vercel-storage.com/file.pdf", targetUrl: "https://target.private.blob.vercel-storage.com/copy", size: 5, sha256: createHash("sha256").update("hello").digest("hex") };
const stores = { publicStoreId: "store_legacy", privateStoreId: "store_target" };
function fixture({ corrupt = false, missing = false, publicRead = false } = {}) {
  const deletions: string[] = [];
  const client = {
    get: async (url: string) => missing && url === proof.targetUrl ? null : { statusCode: 200, blob: { etag: '"original-etag"' }, stream: new Response(corrupt && url === proof.targetUrl ? "wrong" : "hello").body },
    fetch: async () => new Response(null, { status: publicRead ? 200 : 403 }),
    del: async (url: string, options: { storeId: string; ifMatch: string }) => {
      assert.equal(url, proof.sourceUrl);
      assert.equal(options.storeId, stores.publicStoreId);
      assert.equal(options.ifMatch, '"original-etag"');
      deletions.push(url);
    },
  } as unknown as NonNullable<Parameters<typeof removeVerifiedPublicCopy>[3]>;
  return { client, deletions };
}

test("public removal verifies both byte streams and uses an unchanged-source condition", async () => {
  const f = fixture();
  let guardRan = false;
  await removeVerifiedPublicCopy(proof, stores, async () => { guardRan = true; assert.equal(f.deletions.length, 0); }, f.client);
  assert.equal(guardRan, true);
  assert.deepEqual(f.deletions, [proof.sourceUrl]);
});

test("missing or corrupt private copies, public exposure, and changed application references block deletion", async () => {
  for (const f of [fixture({ corrupt: true }), fixture({ missing: true }), fixture({ publicRead: true })]) {
    await assert.rejects(() => removeVerifiedPublicCopy(proof, stores, async () => {}, f.client));
    assert.equal(f.deletions.length, 0);
  }
  const f = fixture();
  await assert.rejects(() => removeVerifiedPublicCopy(proof, stores, async () => { throw new Error("Changed reference"); }, f.client));
  assert.equal(f.deletions.length, 0);
});

test("cleanup rejects unapproved stores and requires explicit administrator confirmation", async () => {
  const f = fixture();
  await assert.rejects(() => removeVerifiedPublicCopy({ ...proof, sourceUrl: "https://other.public.blob.vercel-storage.com/a" }, stores, async () => {}, f.client));
  assert.equal(f.deletions.length, 0);
  const action = readFileSync(new URL("../../app/settings/storage/actions.ts", import.meta.url), "utf8").split("export async function cleanupLegacyFiles")[1];
  const call = action.indexOf("await cleanupLegacyPublicBatch");
  for (const text of ['requirePermission("settings")', 'requirePermission("users")', 'formData.get("confirmRemoval") !== "on"']) assert.ok(action.indexOf(text) >= 0 && action.indexOf(text) < call);
});
