"use server";

import { requirePermission } from "@/lib/auth";
import { checkPrivateStorage } from "@/lib/storage/private-storage-check";

export type StorageCheckState = { ok: boolean; message: string };

export async function testPrivateStorage(): Promise<StorageCheckState> {
  await requirePermission("settings");
  await requirePermission("users");
  try {
    const result = await checkPrivateStorage(process.env.BLOB_PRIVATE_STORE_ID || process.env.BLOB_PRIVATE_CANDIDATE_STORE_ID);
    return { ok: true, message: `Özel yükleme, yetkili indirme, içerik doğrulama ve dosyaya özel yükleme izni başarılı. Anonim erişim: ${result.anonymousStatus}. Geçici test dosyası kaldırıldı.` };
  } catch (error) {
    console.error("[storage-check] Failed", { name: error instanceof Error ? error.name : "Unknown" });
    return { ok: false, message: "Özel depolama testi başarısız. Bağlantı veya ortam yetkisi kontrol edilmeli; etkinleştirme yapılmamalı." };
  }
}
