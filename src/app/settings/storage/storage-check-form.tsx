"use client";

import { useActionState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { testPrivateStorage, type StorageCheckState } from "./actions";

export function StorageCheckForm() {
  const [state, action, pending] = useActionState<StorageCheckState, FormData>(async () => testPrivateStorage(), { ok: false, message: "" });
  return <form action={action} className="space-y-3">
    <Button disabled={pending}><ShieldCheck className="size-4" />{pending ? "Kontrol ediliyor..." : "Özel Depolamayı Test Et"}</Button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
  </form>;
}
