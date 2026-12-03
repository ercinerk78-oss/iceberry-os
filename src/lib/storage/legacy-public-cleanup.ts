import { createHash } from "node:crypto";
import { get } from "@vercel/blob";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { legacyFileInventory } from "./legacy-file-migration";
import { validatedPrivateBlobUrl, validatedBlobUrl } from "./blob-url";
import { boundedBytes } from "./verified-blob-copy";
import { removeVerifiedPublicCopy } from "./verified-public-removal";

const sourceId = (url: string) => createHash("sha256").update(url).digest("hex");
const manifestSchema = z.object({
  version: z.literal(1),
  proof: z.object({ sourceUrl: z.string(), targetUrl: z.string(), sha256: z.string(), size: z.number() }),
  previousReferences: z.array(z.object({ kind: z.enum(["document", "location", "academy"]), id: z.string() })),
});

export async function cleanupLegacyPublicBatch(userId: string) {
  const inventory = await legacyFileInventory();
  if (inventory.fileCount || inventory.recordCount || inventory.publicCopyCount > 27) throw new Error("Taşıma tamamlanmamış veya onaylanan dosya kapsamı değişmiş.");
  let removed = 0;
  for (const object of inventory.objects.slice(0, 3)) {
    const migration = await prisma.auditLog.findFirst({ where: { action: "STORAGE_FILE_MIGRATED", entityType: "DocumentStorageMigration", entityId: sourceId(object.url) }, orderBy: { createdAt: "desc" }, select: { description: true } });
    if (!migration) throw new Error("Dosyanın tamamlanmış taşıma kaydı yok.");
    const receipt = z.object({ manifest: z.string() }).parse(JSON.parse(migration.description || "{}"));
    const manifestUrl = validatedPrivateBlobUrl(receipt.manifest, inventory.stores.privateStoreId);
    if (!new URL(manifestUrl).pathname.startsWith("/migration-manifests/")) throw new Error("Geri dönüş kaydı geçersiz.");
    const stored = await get(manifestUrl, { storeId: inventory.stores.privateStoreId, access: "private", useCache: false, abortSignal: AbortSignal.timeout(15_000) });
    if (!stored || stored.statusCode !== 200) throw new Error("Geri dönüş kaydı okunamadı.");
    const manifest = manifestSchema.parse(JSON.parse((await boundedBytes(new Response(stored.stream), 1024 * 1024)).toString("utf8")));
    if (manifest.proof.sourceUrl !== object.url || manifest.proof.size !== object.size) throw new Error("Kaynak dosya taşıma kaydıyla eşleşmiyor.");
    await removeVerifiedPublicCopy(manifest.proof, inventory.stores, async () => {
      for (const row of manifest.previousReferences) {
        const current = row.kind === "document"
          ? await prisma.document.count({ where: { id: row.id, filePath: manifest.proof.targetUrl } })
          : row.kind === "location"
            ? await prisma.candidateLocationDocument.count({ where: { id: row.id, filePath: manifest.proof.targetUrl } })
            : await prisma.academyMediaAsset.count({ where: { id: row.id, filePath: manifest.proof.targetUrl } });
        if (current !== 1) throw new Error("OS dosya bağlantısı değişmiş; açık kopya korunuyor.");
      }
      const references = await Promise.all([
        prisma.document.count({ where: { filePath: object.url } }),
        prisma.candidateLocationDocument.count({ where: { OR: [{ filePath: object.url }, { fileUrl: object.url }] } }),
        prisma.academyMediaAsset.count({ where: { OR: [{ filePath: object.url }, { fileUrl: object.url }, { thumbnailUrl: object.url }] } }),
      ]);
      if (references.some(count => count > 0)) throw new Error("Eski adres hâlâ kullanılıyor; açık kopya korunuyor.");
      await prisma.auditLog.create({ data: { userId, action: "STORAGE_PUBLIC_DELETE_REQUESTED", entityType: "DocumentStorageMigration", entityId: sourceId(object.url), description: JSON.stringify({ sourceUrl: object.url, targetUrl: manifest.proof.targetUrl, manifest: manifestUrl, sha256: manifest.proof.sha256 }) } });
    });
    await prisma.auditLog.create({ data: { userId, action: "STORAGE_PUBLIC_COPY_REMOVED", entityType: "DocumentStorageMigration", entityId: sourceId(object.url), description: "Doğrulanan özel kopya ve OS bağlantıları korunarak eski açık kopya kaldırıldı." } });
    removed++;
  }
  return { removed, remaining: (await legacyFileInventory()).publicCopyCount };
}

export async function verifyRemovedPublicLinks() {
  const inventory = await legacyFileInventory();
  const rows = await prisma.auditLog.findMany({ where: { action: "STORAGE_PUBLIC_DELETE_REQUESTED", entityType: "DocumentStorageMigration" }, select: { description: true } });
  const urls = [...new Set(rows.map(row => z.object({ sourceUrl: z.string() }).parse(JSON.parse(row.description || "{}")).sourceUrl))];
  let closed = 0;
  for (let index = 0; index < urls.length; index += 9) {
    const results = await Promise.all(urls.slice(index, index + 9).map(async value => {
    const url = validatedBlobUrl(value);
    if (!url.startsWith(inventory.stores.prefix)) throw new Error("Kaynak alan eşleşmiyor.");
    const response = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    await response.body?.cancel();
      return [401, 403, 404, 410].includes(response.status);
    }));
    closed += results.filter(Boolean).length;
  }
  return { checked: urls.length, closed, remainingObjects: inventory.publicCopyCount };
}
