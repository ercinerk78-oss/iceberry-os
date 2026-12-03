"use client";

import { useActionState } from "react";
import { ShieldCheck, FolderLock, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { testPrivateStorage, migrateLegacyFiles, cleanupLegacyFiles, verifyLegacyLinks, type StorageCheckState } from "./actions";

export function StorageCheckForm() {
  const [state, action, pending] = useActionState<StorageCheckState, FormData>(async () => testPrivateStorage(), { ok: false, message: "" });
  return <form action={action} className="space-y-3">
    <Button disabled={pending}><ShieldCheck className="size-4" />{pending ? "Kontrol ediliyor..." : "Özel Depolamayı Test Et"}</Button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
  </form>;
}

export function StorageMigrationForm({ remaining }: { remaining: number }) {
  const [state, action, pending] = useActionState<StorageCheckState, FormData>(async () => migrateLegacyFiles(), { ok: false, message: "" });
  return <form action={action} className="space-y-3">
    <Button disabled={pending || remaining === 0}><FolderLock className="size-4" />{pending ? "Taşınıyor..." : "Sonraki 3 Dosyayı Taşı"}</Button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
  </form>;
}

export function StorageCleanupForm({ remaining, blocked }: { remaining: number; blocked: boolean }) {
  const [state, action, pending] = useActionState<StorageCheckState, FormData>(async (_, formData) => cleanupLegacyFiles(formData), { ok: false, message: "" });
  return <form action={action} className="space-y-3 border-t pt-4">
    <label className="flex items-start gap-2 text-sm"><input name="confirmRemoval" type="checkbox" required className="mt-1" disabled={pending || blocked || remaining === 0} />Eski açık kopyalar kaldırılsın; eski dış bağlantılar kapansın. Doğrulanan özel dosyalar korunsun.</label>
    <Button variant="destructive" disabled={pending || blocked || remaining === 0}><Unlink className="size-4" />{pending ? "Doğrulanıp kaldırılıyor..." : "Doğrulanan 3 Açık Kopyayı Kaldır"}</Button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
  </form>;
}

export function StoragePublicVerificationForm() {
  const [state, action, pending] = useActionState<StorageCheckState, FormData>(async () => verifyLegacyLinks(), { ok: false, message: "" });
  return <form action={action} className="space-y-3 border-t pt-4">
    <Button variant="outline" disabled={pending}><ShieldCheck className="size-4" />{pending ? "Bağlantılar kontrol ediliyor..." : "Eski Bağlantıları Kontrol Et"}</Button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
  </form>;
}
