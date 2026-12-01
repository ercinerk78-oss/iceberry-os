import { randomUUID, createHash } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { privateBlobStoreId, validatedPrivateBlobUrl } from "../src/lib/storage/blob-url";

async function main() {
  const storeId = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
  if (!storeId) throw new Error("BLOB_PRIVATE_STORE_ID is required.");
  const content = Buffer.from("Iceberry OS private storage connectivity check. No customer data.");
  const blob = await put(`security-checks/${randomUUID()}.txt`, content, { storeId, access: "private", addRandomSuffix: false, contentType: "text/plain" });
  try {
    validatedPrivateBlobUrl(blob.url, storeId);
    const result = await get(blob.url, { storeId, access: "private", useCache: false });
    if (!result || result.statusCode !== 200) throw new Error("Authenticated private read failed.");
    const actual = Buffer.from(await new Response(result.stream).arrayBuffer());
    if (createHash("sha256").update(actual).digest("hex") !== createHash("sha256").update(content).digest("hex")) throw new Error("Private content verification failed.");
    const anonymous = await fetch(blob.url, { redirect: "manual", cache: "no-store" });
    if (![401, 403, 404].includes(anonymous.status)) throw new Error(`Anonymous request did not deny access: ${anonymous.status}`);
    console.log(JSON.stringify({ privateUpload: true, authenticatedRead: true, bytesMatch: true, anonymousStatus: anonymous.status }));
  } finally {
    await del(blob.url, { storeId });
    console.log(JSON.stringify({ temporaryCheckFileRemoved: true }));
  }
}

main().catch(error => {
  const message = error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]").replace(/eyJ[A-Za-z0-9_.-]+|vercel_blob_[A-Za-z0-9_]+/g, "[REDACTED]") : "Unknown failure";
  console.error("Private storage connectivity check failed; activation must remain disabled.", message);
  process.exitCode = 1;
});
