import { createHash, randomUUID } from "node:crypto";
import { list, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { privateBlobStoreId } from "./blob-url";
import { copyVerifiedBlob } from "./verified-blob-copy";

type FileReference = { kind: "document" | "location" | "academy"; id: string; url: string; fileName: string | null; fileUrl: string | null; size: number; mimeType: string };
const sourceId = (url: string) => createHash("sha256").update(url).digest("hex");

function migrationStores() {
  const publicStoreId = privateBlobStoreId(process.env.BLOB_LEGACY_PUBLIC_STORE_ID || process.env.BLOB_STORE_ID);
  const privateStoreId = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
  if (!publicStoreId || !privateStoreId || publicStoreId === privateStoreId) throw new Error("Dosya taşıma alanları tanımlı değil.");
  return { publicStoreId, privateStoreId, prefix: `https://${publicStoreId.slice(6).toLowerCase()}.public.blob.vercel-storage.com/` };
}

export async function legacyFileInventory() {
  const stores = migrationStores();
  const [documents, locations, academy] = await Promise.all([
    prisma.document.findMany({ where: { filePath: { startsWith: stores.prefix } }, select: { id: true, filePath: true, fileName: true, fileSize: true, mimeType: true } }),
    prisma.candidateLocationDocument.findMany({ where: { filePath: { startsWith: stores.prefix } }, select: { id: true, filePath: true, fileName: true, fileUrl: true, fileSize: true, mimeType: true } }),
    prisma.academyMediaAsset.findMany({ where: { filePath: { startsWith: stores.prefix }, sourceType: { notIn: ["YOUTUBE", "VIMEO"] } }, select: { id: true, filePath: true, fileName: true, fileUrl: true, fileSize: true, mimeType: true } }),
  ]);
  const references: FileReference[] = [
    ...documents.map(row => ({ kind: "document" as const, id: row.id, url: row.filePath, fileName: row.fileName, fileUrl: null, size: row.fileSize, mimeType: row.mimeType })),
    ...locations.map(row => ({ kind: "location" as const, id: row.id, url: row.filePath, fileName: row.fileName, fileUrl: row.fileUrl, size: row.fileSize, mimeType: row.mimeType })),
    ...academy.map(row => ({ kind: "academy" as const, id: row.id, url: row.filePath!, fileName: row.fileName, fileUrl: row.fileUrl, size: row.fileSize ?? -1, mimeType: row.mimeType || "application/octet-stream" })),
  ];
  const objects: { url: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ storeId: stores.publicStoreId, cursor, limit: 1000 });
    objects.push(...page.blobs.map(blob => ({ url: blob.url, size: blob.size })));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const completed = await prisma.auditLog.findMany({ where: { action: "STORAGE_FILE_MIGRATED", entityType: "DocumentStorageMigration", entityId: { in: objects.map(blob => sourceId(blob.url)) } }, select: { entityId: true } });
  const completedSources = new Set(completed.map(row => row.entityId));
  const referencedSources = new Set(references.map(row => row.url));
  const pending = objects.filter(blob => referencedSources.has(blob.url) || !completedSources.has(sourceId(blob.url)));
  if (references.some(row => !objects.some(blob => blob.url === row.url))) throw new Error("Kayıtlı dosyalardan biri kaynak alanda bulunamadı.");
  return { stores, references, pending, objects, fileCount: pending.length, recordCount: references.length, publicCopyCount: objects.length };
}

export async function migrateLegacyFileBatch(userId: string) {
  const inventory = await legacyFileInventory();
  const objects = inventory.pending.slice(0, 3);
  let migrated = 0;
  for (const object of objects) {
    const url = object.url;
    const references = inventory.references.filter(row => row.url === url);
    if (references.some(row => row.size !== references[0].size)) throw new Error("Aynı dosyanın boyut kayıtları tutarsız; işlem durduruldu.");
    const proof = await copyVerifiedBlob({ url, size: references[0]?.size ?? object.size, mimeType: references[0]?.mimeType ?? "application/octet-stream" }, inventory.stores);
    // Write the recovery manifest before changing any database reference.
    const manifest = await put(`migration-manifests/${randomUUID()}.json`, JSON.stringify({ version: 1, createdAt: new Date().toISOString(), userId, proof, previousReferences: references }), { access: "private", storeId: inventory.stores.privateStoreId, addRandomSuffix: false, allowOverwrite: false, contentType: "application/json" });
    await prisma.$transaction(async tx => {
      for (const row of references) {
        const result = row.kind === "document"
          ? await tx.document.updateMany({ where: { id: row.id, filePath: row.url }, data: { filePath: proof.targetUrl } })
          : row.kind === "location"
            ? await tx.candidateLocationDocument.updateMany({ where: { id: row.id, filePath: row.url }, data: { filePath: proof.targetUrl, fileUrl: `/api/locations/documents/${row.fileName}` } })
            : await tx.academyMediaAsset.updateMany({ where: { id: row.id, filePath: row.url }, data: { filePath: proof.targetUrl, fileUrl: proof.targetUrl } });
        if (result.count !== 1) throw new Error("Dosya kaydı eşzamanlı değişti; bağlantılar güncellenmedi.");
      }
      await tx.auditLog.create({ data: { userId, action: "STORAGE_FILE_MIGRATED", entityType: "DocumentStorageMigration", entityId: sourceId(url), description: JSON.stringify({ manifest: manifest.url, size: proof.size, sha256: proof.sha256, referenceCount: references.length, oldPublicCopyRetained: true }) } });
    }, { maxWait: 10_000, timeout: 15_000 });
    migrated += 1;
  }
  return { migrated, remaining: (await legacyFileInventory()).fileCount };
}
