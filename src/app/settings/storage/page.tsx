import { AppShell } from "@/components/app-shell";
import { requirePermission } from "@/lib/auth";
import { StorageCheckForm, StorageMigrationForm, StorageCleanupForm, StoragePublicVerificationForm } from "./storage-check-form";
import { legacyFileInventory } from "@/lib/storage/legacy-file-migration";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function StorageSettingsPage() {
  await requirePermission("settings");
  await requirePermission("users");
  let inventory: Awaited<ReturnType<typeof legacyFileInventory>> | null = null;
  let inventoryFailed = false;
  if (process.env.BLOB_PRIVATE_STORE_ID) {
    try { inventory = await legacyFileInventory(); }
    catch { inventoryFailed = true; }
  }
  return <AppShell activeHref="/settings" eyebrow="Sistem ayarları" title="Dosya Depolama">
    <div className="space-y-4">
      <p className="font-semibold">Özel depolama: {process.env.BLOB_PRIVATE_STORE_ID ? "Etkin" : "Etkin değil"}</p>
      <StorageCheckForm />
      {inventoryFailed ? <p role="alert" className="text-rose-700">Dosya envanteri doğrulanamadı. Taşıma kapalı; mevcut dosyalar değiştirilmedi.</p> : null}
      {inventory ? <section className="space-y-3 border-t pt-4">
        <h2 className="text-lg font-semibold">Eski Dosyaları Taşıma</h2>
        <p>Kalan dosya: {inventory.fileCount} · Bağlı kayıt: {inventory.recordCount}</p>
        <p>Eski alanda tutulan açık kopya: {inventory.publicCopyCount}</p>
        <StorageMigrationForm remaining={inventory.fileCount} />
        <StorageCleanupForm remaining={inventory.publicCopyCount} blocked={inventory.fileCount > 0 || inventory.recordCount > 0 || inventory.publicCopyCount > 27} />
        <StoragePublicVerificationForm />
      </section> : null}
    </div>
  </AppShell>;
}
