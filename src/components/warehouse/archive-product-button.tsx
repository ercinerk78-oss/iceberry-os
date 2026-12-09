"use client";

import { useFormStatus } from "react-dom";
import { archiveProduct } from "@/app/orders/actions";
import { Button } from "@/components/ui/button";

export function ArchiveProductButton({ productId, productName }: { productId: string; productName: string }) {
  return <form action={archiveProduct.bind(null, productId)} onSubmit={event => {
    if (!window.confirm(`${productName} adlı ürünü pasife almak istediğinize emin misiniz?`)) event.preventDefault();
  }}>
    <input type="hidden" name="confirmArchive" value="yes" />
    <ArchiveSubmit />
  </form>;
}

function ArchiveSubmit() {
  const { pending } = useFormStatus();
  return <Button size="sm" variant="destructive" disabled={pending}>{pending ? "İşleniyor..." : "Pasife Al"}</Button>;
}
