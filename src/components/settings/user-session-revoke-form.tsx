"use client";

import { useActionState } from "react";
import { LogOut } from "lucide-react";
import { revokeSessions } from "@/app/settings/users/session-actions";
import { Button } from "@/components/ui/button";

export function UserSessionRevokeForm({ userId, userName }: { userId: string; userName: string }) {
  const [state, action, pending] = useActionState(revokeSessions.bind(null, userId), { success: false, message: "" });
  return (
    <form action={action} className="flex flex-wrap items-center gap-2" onSubmit={event => {
      if (!window.confirm(`${userName} kullanıcısının tüm cihazlardaki oturumları kapatılsın mı? Yeniden giriş yapması gerekecek.`)) event.preventDefault();
    }}>
      <Button size="sm" variant="outline" disabled={pending}><LogOut className="size-4" />{pending ? "Kapatılıyor..." : "Tüm Oturumları Kapat"}</Button>
      {state.message && <p role="status" className={`text-xs ${state.success ? "text-emerald-700" : "text-rose-700"}`}>{state.message}</p>}
    </form>
  );
}
