import { createHash, randomUUID } from "node:crypto";
import { del, get, issueSignedToken, put } from "@vercel/blob";
import { privateBlobStoreId, validatedPrivateBlobUrl } from "./blob-url";

const provider = { put, get, issueSignedToken, del, fetch };

export async function checkPrivateStorage(value: string | undefined, client = provider) {
  const storeId = privateBlobStoreId(value);
  if (!storeId) throw new Error("Özel depolama test alanı tanımlı değil.");
  const content = Buffer.from("Iceberry OS private storage check. No customer data.");
  const pathname = `security-checks/${randomUUID()}.txt`;
  const blob = await client.put(pathname, content, { storeId, access: "private", addRandomSuffix: false, contentType: "text/plain" });
  try {
    validatedPrivateBlobUrl(blob.url, storeId);
    const result = await client.get(blob.url, { storeId, access: "private", useCache: false });
    if (!result || result.statusCode !== 200) throw new Error("Yetkili dosya okuma testi başarısız.");
    const bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== createHash("sha256").update(content).digest("hex")) throw new Error("Dosya içeriği doğrulanamadı.");
    const anonymous = await client.fetch(blob.url, { redirect: "manual", cache: "no-store" });
    if (![401, 403, 404].includes(anonymous.status)) throw new Error("Anonim erişim engeli doğrulanamadı.");
    await client.issueSignedToken({ storeId, pathname: `security-checks/${randomUUID()}.txt`, operations: ["put"], validUntil: Date.now() + 60_000, maximumSizeInBytes: 1024 });
    return { privateUpload: true, authenticatedRead: true, bytesMatch: true, anonymousStatus: anonymous.status, scopedUploadAuthorization: true };
  } finally {
    await client.del(blob.url, { storeId });
  }
}
