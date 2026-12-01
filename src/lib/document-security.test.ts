import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { documentResponseHeaders } from "./document-response";
import { validatedBlobUrl } from "./storage/blob-url";

test("document reads only accept HTTPS public Blob addresses", () => {
  assert.equal(validatedBlobUrl("https://store-id.public.blob.vercel-storage.com/documents/a.pdf"), "https://store-id.public.blob.vercel-storage.com/documents/a.pdf");
  for (const value of ["http://store.public.blob.vercel-storage.com/a", "https://localhost/a", "http://169.254.169.254/", "https://store.public.blob.vercel-storage.com.evil.test/a", "https://user:pass@store.public.blob.vercel-storage.com/a", "https://store.public.blob.vercel-storage.com:8080/a", "file:///etc/passwd"]) assert.throws(() => validatedBlobUrl(value));
});

test("active document types download instead of executing on the application origin", () => {
  for (const type of ["text/html", "image/svg+xml", "application/javascript"]) {
    const headers = documentResponseHeaders('test"\r\n.html', type, 123, false);
    assert.equal(headers.get("Content-Type"), "application/octet-stream");
    assert.ok(headers.get("Content-Disposition")!.startsWith("attachment;"));
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(headers.get("Cache-Control"), "private, no-store");
  }
  assert.ok(documentResponseHeaders("Türkçe.pdf", "application/pdf", 12, false).get("Content-Disposition")!.startsWith("inline;"));
  assert.ok(documentResponseHeaders("Türkçe.pdf", "application/pdf", 12, true).get("Content-Disposition")!.startsWith("attachment;"));
});

test("document queries are guarded and remote reads reject redirects", () => {
  const page = readFileSync(new URL("../app/documents/page.tsx", import.meta.url), "utf8");
  const guard = page.indexOf('await requirePermission("documents")');
  assert.ok(guard !== -1 && guard < page.indexOf("await prisma.document.findMany"));
  const storage = readFileSync(new URL("./storage/vercel-blob-storage.ts", import.meta.url), "utf8");
  assert.ok(storage.includes('redirect: "error"'));
});
