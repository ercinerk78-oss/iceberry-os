"use client";
import { useActionState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveMarginSnapshot } from "@/app/warehouse/profitability/actions";

export function MarginSnapshotButton({ submissionId }: { submissionId: string }) {
  const [state, action, pending] = useActionState(saveMarginSnapshot, { message: "" });
  return <form action={action} className="space-y-2"><input type="hidden" name="submissionId" value={submissionId} /><Button disabled={pending}><Save className="size-4" />{pending ? "Kaydediliyor…" : "Stok Marjını Arşive Kaydet"}</Button>{state.message ? <p role="status" className="text-sm">{state.message}</p> : null}</form>;
}
