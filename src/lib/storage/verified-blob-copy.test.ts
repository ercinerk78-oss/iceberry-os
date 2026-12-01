import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { copyVerifiedBlob } from "./verified-blob-copy";

function fixture(corrupt = false, anonymousStatus = 403) {
  let target: Buffer | null = null;
  let puts = 0;
  const client = {
    fetch: async (url: string) => url.includes(".public.") ? new Response("hello") : new Response(null, { status: anonymousStatus }),
    put: async (pathname: string, data: Buffer) => { puts++; target = Buffer.from(data); return { url: `https://target.private.blob.vercel-storage.com/${pathname}` }; },
    get: async () => target ? { statusCode: 200, stream: new Response(corrupt ? "wrong" : new Uint8Array(target)).body } : null,
  } as unknown as NonNullable<Parameters<typeof copyVerifiedBlob>[2]>;
  return { client, puts: () => puts };
}
const source = { url: "https://legacy.public.blob.vercel-storage.com/document.pdf", size: 5, mimeType: "application/pdf" };
const stores = { publicStoreId: "store_legacy", privateStoreId: "store_target" };

test("migration checks source and private bytes, denies anonymous access, and reuses verified copies", async () => {
  const f = fixture();
  const first = await copyVerifiedBlob(source, stores, f.client);
  const second = await copyVerifiedBlob(source, stores, f.client);
  assert.equal(first.sha256, second.sha256);
  assert.equal(first.targetUrl, second.targetUrl);
  assert.equal(f.puts(), 1);
});

test("mismatched source size, invalid source store, corrupted copies and public exposure stop migration", async () => {
  for (const [input, f] of [[{ ...source, size: 6 }, fixture()], [{ ...source, url: "https://other.public.blob.vercel-storage.com/a" }, fixture()], [source, fixture(true)], [source, fixture(false, 200)]] as const) {
    await assert.rejects(() => copyVerifiedBlob(input, stores, f.client));
  }
});

test("migration preserves originals and changes references only after a private recovery manifest", () => {
  const service = readFileSync(new URL("./legacy-file-migration.ts", import.meta.url), "utf8");
  assert.ok(service.indexOf('put(`migration-manifests/') < service.indexOf("await prisma.$transaction"));
  assert.ok(service.includes("filePath: row.url"));
  assert.ok(service.includes("result.count !== 1"));
  assert.ok(!/\bdel\(|deleteMany\(|\.delete\(/.test(service));
  const action = readFileSync(new URL("../../app/settings/storage/actions.ts", import.meta.url), "utf8").split("export async function migrateLegacyFiles")[1];
  assert.ok(action.indexOf('requirePermission("settings")') < action.indexOf("await migrateLegacyFileBatch"));
  assert.ok(action.indexOf('requirePermission("users")') < action.indexOf("await migrateLegacyFileBatch"));
});
