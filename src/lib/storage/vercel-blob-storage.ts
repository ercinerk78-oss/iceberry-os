import { randomUUID } from "node:crypto";
import path from "node:path";

import { del, get, put } from "@vercel/blob";

import type { StorageService, StoredFile } from "./types";
import { blobAccess, privateBlobStoreId, validatedBlobUrl, validatedPrivateBlobUrl } from "./blob-url";

export class VercelBlobStorageService implements StorageService {
  async save(file: File): Promise<StoredFile> {
    const storeId = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
    const extension = path.extname(file.name).toLowerCase();
    const fileName = `${randomUUID()}${extension}`;
    const now = new Date();
    const pathname = `documents/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${fileName}`;
    const blob = await put(pathname, file, {
      access: storeId ? "private" : "public",
      ...(storeId ? { storeId } : {}),
      addRandomSuffix: false,
      contentType: file.type || "application/octet-stream",
    });

    return { fileName, filePath: blob.url, fileUrl: blob.url };
  }

  async read(filePath: string): Promise<Buffer> {
    if (blobAccess(filePath) === "private") {
      const storeId = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
      const result = await get(validatedPrivateBlobUrl(filePath, storeId), { access: "private", storeId, useCache: false });
      if (!result || result.statusCode !== 200) throw new Error("Dosya okunamadı.");
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    }
    const response = await fetch(validatedBlobUrl(filePath), { redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error("Dosya okunamadı.");
    return Buffer.from(await response.arrayBuffer());
  }

  async remove(filePath: string): Promise<void> {
    if (blobAccess(filePath) === "private") {
      const storeId = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
      await del(validatedPrivateBlobUrl(filePath, storeId), { storeId });
      return;
    }
    await del(validatedBlobUrl(filePath)).catch(() => undefined);
  }
}
