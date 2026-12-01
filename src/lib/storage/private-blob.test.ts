import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { blobAccess, privateBlobStoreId, validatedBlobUrl, validatedPrivateBlobUrl } from "./blob-url";

test("private files require an explicit matching store", () => {
  const url = "https://abc123.private.blob.vercel-storage.com/documents/report.pdf";
  assert.equal(blobAccess(url), "private");
  assert.equal(validatedPrivateBlobUrl(url, "store_AbC123"), url);
  assert.throws(() => validatedPrivateBlobUrl(url, undefined));
  assert.throws(() => validatedPrivateBlobUrl(url, "store_other"));
  assert.throws(() => validatedBlobUrl(url));
  assert.throws(() => validatedPrivateBlobUrl("https://abc123.public.blob.vercel-storage.com/a", "store_AbC123"));
});

test("private configuration never silently falls back on invalid store identifiers", () => {
  assert.equal(privateBlobStoreId(undefined), undefined);
  assert.equal(privateBlobStoreId(""), undefined);
  for (const value of ["abc123", "store_", "store_ab/c", " store_abc", "store_abc\n"]) assert.throws(() => privateBlobStoreId(value));
  for (const value of ["https://abc123.private.blob.vercel-storage.com.evil.test/a", "http://abc123.private.blob.vercel-storage.com/a", "https://user:pass@abc123.private.blob.vercel-storage.com/a"]) assert.throws(() => validatedPrivateBlobUrl(value, "store_abc123"));
});

test("location uploads require private credentials instead of falling back to public tokens", () => {
  const route = readFileSync(new URL("../../app/api/locations/upload/route.ts", import.meta.url), "utf8");
  assert.ok(route.includes("privateStore && !process.env.BLOB_PRIVATE_READ_WRITE_TOKEN"));
  assert.ok(route.includes("token: process.env.BLOB_PRIVATE_READ_WRITE_TOKEN"));
  const component = readFileSync(new URL("../../components/locations/location-forms.tsx", import.meta.url), "utf8");
  assert.ok(component.includes('access?: "public" | "private"'));
  assert.ok(!component.includes('access: "public"'));
});
