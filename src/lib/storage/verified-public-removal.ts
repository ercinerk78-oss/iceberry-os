import { createHash } from "node:crypto";
import { del, get } from "@vercel/blob";
import { validatedBlobUrl, validatedPrivateBlobUrl, privateBlobStoreId } from "./blob-url";
import { boundedBytes } from "./verified-blob-copy";

const provider = { get, del, fetch };
export type RemovalProof = { sourceUrl: string; targetUrl: string; sha256: string; size: number };

export async function removeVerifiedPublicCopy(proof: RemovalProof, stores: { publicStoreId: string; privateStoreId: string }, beforeDelete: () => Promise<void>, client = provider) {
  const publicId = privateBlobStoreId(stores.publicStoreId);
  const privateId = privateBlobStoreId(stores.privateStoreId);
  const source = new URL(validatedBlobUrl(proof.sourceUrl));
  if (!publicId || !privateId || publicId === privateId || source.hostname !== `${publicId.slice(6).toLowerCase()}.public.blob.vercel-storage.com` || source.search) throw new Error("Kaynak alan doğrulanamadı.");
  validatedPrivateBlobUrl(proof.targetUrl, privateId);
  if (!Number.isSafeInteger(proof.size) || proof.size < 0 || proof.size > 64 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(proof.sha256)) throw new Error("Taşıma kanıtı geçersiz.");
  const original = await client.get(proof.sourceUrl, { access: "public", storeId: publicId, useCache: false, abortSignal: AbortSignal.timeout(15_000) });
  const copy = await client.get(proof.targetUrl, { access: "private", storeId: privateId, useCache: false, abortSignal: AbortSignal.timeout(15_000) });
  if (!original || original.statusCode !== 200 || !original.blob.etag || !copy || copy.statusCode !== 200) throw new Error("Kaynak ve özel kopya yeniden doğrulanamadı.");
  for (const result of [original, copy]) {
    const bytes = await boundedBytes(new Response(result.stream), proof.size);
    if (bytes.length !== proof.size || createHash("sha256").update(bytes).digest("hex") !== proof.sha256) throw new Error("Dosya içeriği taşıma kaydıyla eşleşmiyor.");
  }
  const anonymous = await client.fetch(proof.targetUrl, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  await anonymous.body?.cancel();
  if (![401, 403, 404].includes(anonymous.status)) throw new Error("Özel kopya anonim erişime kapalı değil.");
  await beforeDelete();
  await client.del(proof.sourceUrl, { storeId: publicId, ifMatch: original.blob.etag });
}
