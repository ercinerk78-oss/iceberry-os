"use server";

import { requirePermission } from "@/lib/auth";
import { checkPrivateStorage } from "@/lib/storage/private-storage-check";
import { migrateLegacyFileBatch } from "@/lib/storage/legacy-file-migration";
import { revalidatePath } from "next/cache";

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

export async function migrateLegacyFiles(): Promise<StorageCheckState> {
  const user = await requirePermission("settings");
  await requirePermission("users");
  try {
    const result = await migrateLegacyFileBatch(user.id);
    revalidatePath("/settings/storage");
    revalidatePath("/documents");
    return { ok: true, message: `${result.migrated} dosya doğrulanarak taşındı. Kalan: ${result.remaining}. Eski açık kopyalar silinmedi.` };
  } catch (error) {
    const reason = error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]").replace(/eyJ[A-Za-z0-9_.-]+|vercel_blob_[A-Za-z0-9_]+/g, "[REDACTED]") : "Unknown";
    console.error("[storage-migration] Batch stopped", { name: error instanceof Error ? error.name : "Unknown", reason });
    revalidatePath("/settings/storage");
    return { ok: false, message: "Taşıma durduruldu. Tamamlanan dosyalar korunuyor; eski kopyalar silinmedi. Kayıt veya dosya doğrulaması incelenmeli." };
  }
}
