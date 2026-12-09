"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseProductPrice, productPriceInput } from "@/lib/product-pricing";
import { saveProductPrices } from "@/app/warehouse/stock/price-actions";

type Product = { id: string; name: string; sku: string; purchasePrice: number; salePrice: number; currency: string; unit: string; updatedAt: string };

export function ProductPriceEditor({ product }: { product: Product }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [purchase, setPurchase] = useState("");
  const [sale, setSale] = useState("");
  const [version, setVersion] = useState(product.updatedAt);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const purchasePrice = parseProductPrice(purchase);
  const salePrice = parseProductPrice(sale);
  const valid = Number.isFinite(purchasePrice) && Number.isFinite(salePrice);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || pending) return;
    setPending(true); setMessage("");
    try {
      const result = await saveProductPrices({ productId: product.id, expectedUpdatedAt: version, purchasePrice, salePrice });
      setMessage(result.message);
      if (result.ok) { setOpen(false); router.refresh(); }
    } catch { setMessage("Fiyatlar kaydedilemedi. Oturumunuzu kontrol edip yeniden deneyin."); }
    finally { setPending(false); }
  }

  return <div className="space-y-2">
    {!open ? <Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal px-2 text-xs" onClick={() => {
      setPurchase(productPriceInput(product.purchasePrice)); setSale(productPriceInput(product.salePrice));
      setVersion(product.updatedAt); setMessage(""); setOpen(true);
    }} aria-label={`${product.name} fiyatlarını düzenle`}><Pencil className="size-4" />Fiyat Düzenle</Button> :
      <form onSubmit={event => void save(event)} aria-label={`${product.name} fiyat düzenleme`} className="grid w-64 max-w-full gap-3 rounded-md border bg-white p-3">
        <p className="font-semibold">{product.name} · {product.sku}</p>
        <label className="grid gap-1 font-semibold">Alış birim fiyatı (KDV hariç)
          <input autoFocus disabled={pending} value={purchase} onChange={event => setPurchase(event.target.value)} required inputMode="decimal" placeholder="0,00" className="h-10 min-w-0 rounded-md border px-2 font-normal" />
        </label>
        <label className="grid gap-1 font-semibold">Satış birim fiyatı (KDV hariç)
          <input disabled={pending} value={sale} onChange={event => setSale(event.target.value)} required inputMode="decimal" placeholder="0,00" className="h-10 min-w-0 rounded-md border px-2 font-normal" />
        </label>
        <p className="text-xs text-muted-foreground">{product.currency} / {product.unit}</p>
        {purchase && sale && !valid && <p role="alert" className="text-xs text-red-700">Geçerli bir tutar girin (ör. 1.250,50).</p>}
        {valid && salePrice < purchasePrice && <p className="text-xs font-semibold text-amber-800">Satış fiyatı alış fiyatının altında.</p>}
        <div className="flex gap-2"><Button size="sm" type="submit" disabled={pending || !valid}><Save className="size-4" />{pending ? "Kaydediliyor..." : "Kaydet"}</Button>
          <Button size="sm" type="button" variant="ghost" disabled={pending} onClick={() => { setOpen(false); setMessage(""); }}><X className="size-4" />Vazgeç</Button></div>
      </form>}
    {message && <p role="status" className="max-w-64 text-xs font-semibold">{message}</p>}
  </div>;
}
