import { AppShell } from "@/components/app-shell";
import { requirePermission } from "@/lib/auth";
import { StorageCheckForm } from "./storage-check-form";

export const dynamic = "force-dynamic";

export default async function StorageSettingsPage() {
  await requirePermission("settings");
  await requirePermission("users");
  return <AppShell activeHref="/settings" eyebrow="Sistem ayarları" title="Dosya Depolama">
    <div className="space-y-4">
      <p className="font-semibold">Özel depolama: {process.env.BLOB_PRIVATE_STORE_ID ? "Etkin" : "Etkin değil"}</p>
      <StorageCheckForm />
    </div>
  </AppShell>;
}
