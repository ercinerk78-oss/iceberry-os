import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dateTime } from "@/lib/warehouse";
import { receiptDifference, receiptDocument, receiptStatusLabels } from "@/lib/goods-receipt-history";

export const dynamic = "force-dynamic";
const quantity = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 6 });

export default async function GoodsReceiptDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("warehouse");
  const { id } = await params;
  const receipt = await prisma.goodsReceipt.findUnique({ where: { id }, include: {
    warehouse: { select: { name: true } }, supplier: { select: { name: true } },
    purchaseOrder: { select: { id: true, orderNumber: true, items: { select: { productId: true, productName: true, sku: true } } } },
    items: { include: { product: { select: { name: true, sku: true } } }, orderBy: { createdAt: "asc" } },
  } });
  if (!receipt) notFound();
  const ids = [...new Set([receipt.receivedById, receipt.approvedById].filter((value): value is string => !!value))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const userName = (value: string | null) => users.find(user => user.id === value)?.name ?? (value ? "Kullanıcı kaydı bulunamadı" : "Kaydedilmemiş");
  const fields = [
    ["Mal kabul kaydı", receipt.id], ["Belge / fatura", receiptDocument(receipt)],
    ["Tedarikçi", receipt.supplier?.name ?? "Kaydedilmemiş"], ["Depo", receipt.warehouse.name],
    ["Satın alma siparişi", receipt.purchaseOrder?.orderNumber ?? "Bağlantı yok"],
    ["Durum", receiptStatusLabels[receipt.status] ?? "Diğer"], ["Kayıt tarihi", dateTime(receipt.createdAt)],
    ["Teslim tarihi", receipt.deliveryDate ? dateTime(receipt.deliveryDate) : "Kaydedilmemiş"],
    ["Tamamlanma tarihi", receipt.completedAt ? dateTime(receipt.completedAt) : "Henüz tamamlanmadı"],
    ["Kabulü yapan", userName(receipt.receivedById)], ["Onaylayan", userName(receipt.approvedById)],
    ["Onay tarihi", receipt.approvedAt ? dateTime(receipt.approvedAt) : "Kaydedilmemiş"],
  ];
  return <AppShell activeHref="/warehouse/goods-receipts" eyebrow="Mal Kabul Geçmişi" title="Mal Kabul Detayı">
    <div className="space-y-6">
      <Link href="/warehouse/goods-receipts" className="inline-block text-sm font-semibold underline">Mal Kabullere Dön</Link>
      <dl className="grid gap-x-6 gap-y-4 border-y py-5 sm:grid-cols-2 xl:grid-cols-4">{fields.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}</dl>
      <section className="space-y-3"><h2 className="text-lg font-semibold">Mal Kabul Kalemleri · {receipt.items.length} kalem</h2>
        <p className="text-sm text-muted-foreground">Beklenen miktar, bu teslimat için mal kabul anında kaydedilen miktardır. İnceleme stok miktarlarını değiştirmez.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead><tr>{["Ürün / SKU", "Birim", "Beklenen", "Gelen", "Kabul", "Kabul edilmeyen", "Hasarlı", "Fark (kabul − beklenen)", "Lot / SKT", "Not / fark nedeni"].map(label => <th key={label} className="border-b p-3">{label}</th>)}</tr></thead>
          <tbody>{receipt.items.map(item => {
            const snapshot = receipt.purchaseOrder?.items.find(line => line.productId && line.productId === item.productId);
            const difference = receiptDifference(item.expectedQuantity, item.acceptedQuantity);
            return <tr key={item.id} className={difference || item.damagedQuantity ? "bg-amber-50" : ""}>
              <td className="border-b p-3 font-semibold">{snapshot?.productName ?? item.product?.name ?? "Eşleştirilmemiş ürün"}<span className="block text-xs font-normal">{snapshot?.sku ?? item.product?.sku ?? item.externalProductId ?? "Kod kaydedilmemiş"}</span></td>
              <td className="border-b p-3">{item.unit}</td>{[item.expectedQuantity, item.receivedQuantity, item.acceptedQuantity, Math.max(0, item.receivedQuantity - item.acceptedQuantity), item.damagedQuantity].map((value, index) => <td key={index} className="border-b p-3 tabular-nums">{quantity(value)}</td>)}
              <td className="border-b p-3 font-semibold tabular-nums">{difference > 0 ? "+" : ""}{quantity(difference)}</td>
              <td className="border-b p-3">{item.lotNumber ?? "-"}<span className="block">{item.expirationDate ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul" }).format(item.expirationDate) : "-"}</span></td>
              <td className="max-w-72 whitespace-pre-wrap break-words border-b p-3">{[item.notes, item.discrepancyReason].filter(Boolean).join(" · ") || "-"}</td>
            </tr>;
          })}</tbody></table>{!receipt.items.length && <p className="p-4 text-sm">Bu kayıtta ürün kalemi bulunmuyor.</p>}</div>
      </section>
      <section className="border-t pt-4"><h2 className="font-semibold">Mal Kabul Notu</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm">{receipt.notes || "Not eklenmemiş."}</p></section>
    </div>
  </AppShell>;
}
