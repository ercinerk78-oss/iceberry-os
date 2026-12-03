import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";
import { privateBlobStoreId, validatedBlobUrl, validatedPrivateBlobUrl } from "./blob-url";

const provider = { fetch, get, put };
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const maximumBytes = 64 * 1024 * 1024;

export async function boundedBytes(response: Response, limit: number) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new Error("Dosya boyutu kayıtla eşleşmiyor.");
      }
      chunks.push(Buffer.from(part.value));
    }
    return Buffer.concat(chunks, length);
  } finally {
    reader.releaseLock();
  }
}

export async function copyVerifiedBlob(source: { url: string; size: number; mimeType: string }, stores: { publicStoreId: string; privateStoreId: string }, client = provider) {
  const publicId = privateBlobStoreId(stores.publicStoreId);
  const privateId = privateBlobStoreId(stores.privateStoreId);
  const url = new URL(validatedBlobUrl(source.url));
  if (!publicId || !privateId || publicId === privateId || url.hostname !== `${publicId.slice(6).toLowerCase()}.public.blob.vercel-storage.com` || url.search) throw new Error("Kaynak dosya alanı doğrulanamadı.");
  if (!Number.isSafeInteger(source.size) || source.size < 0 || source.size > maximumBytes) throw new Error("Dosya boyutu güvenli taşıma sınırında değil.");
  const response = await client.fetch(url.href, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Kaynak dosya okunamadı.");
  const bytes = await boundedBytes(response, source.size);
  if (bytes.length !== source.size || bytes.length > maximumBytes) throw new Error("Dosya boyutu kayıtla eşleşmiyor.");
  const hash = sha256(bytes);
  const pathname = `private-migration/${sha256(url.href)}/${hash}`;
  const expectedUrl = `https://${privateId.slice(6).toLowerCase()}.private.blob.vercel-storage.com/${pathname}`;
  let target = await client.get(expectedUrl, { access: "private", storeId: privateId, useCache: false, abortSignal: AbortSignal.timeout(15_000) });
  if (!target) {
    const uploaded = await client.put(pathname, bytes, { access: "private", storeId: privateId, addRandomSuffix: false, allowOverwrite: false, contentType: source.mimeType, abortSignal: AbortSignal.timeout(15_000) });
    if (validatedPrivateBlobUrl(uploaded.url, privateId) !== expectedUrl) throw new Error("Hedef dosya adresi doğrulanamadı.");
    target = await client.get(expectedUrl, { access: "private", storeId: privateId, useCache: false, abortSignal: AbortSignal.timeout(15_000) });
  }
  if (!target || target.statusCode !== 200) throw new Error("Özel kopya okunamadı.");
  const copied = await boundedBytes(new Response(target.stream), source.size);
  if (copied.length !== bytes.length || sha256(copied) !== hash) throw new Error("Özel kopyanın içeriği doğrulanamadı.");
  const anonymous = await client.fetch(expectedUrl, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (![401, 403, 404].includes(anonymous.status)) throw new Error("Özel kopyanın anonim erişimi kapalı değil.");
  return { sourceUrl: url.href, targetUrl: expectedUrl, sha256: hash, size: copied.length, sourceContentType: response.headers.get("content-type") || source.mimeType };
}
