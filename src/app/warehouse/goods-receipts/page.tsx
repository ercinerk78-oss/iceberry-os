import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GoodsReceiptForm } from "@/components/warehouse/goods-receipt-form";
import { prisma } from "@/lib/prisma";
import { emptyOnMissingSchema } from "@/lib/supply-chain-data";
import { dateTime } from "@/lib/warehouse";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { receiptHistoryFilter, receiptStatusLabels, receiptDocument } from "@/lib/goods-receipt-history";

export const dynamic = "force-dynamic";

export default async function GoodsReceiptsPage({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; to?: string; status?: string; page?: string }> }) {
  await requirePermission("warehouse");
  const params = await searchParams;
  const where = receiptHistoryFilter(params);
  const page = Math.max(1, Math.min(100000, Math.floor(Number(params.page) || 1)));
  const pageUrl = (next: number) => { const query = new URLSearchParams(); for (const key of ["q", "from", "to", "status"] as const) if (params[key]) query.set(key, params[key]!); query.set("page", String(next)); return `/warehouse/goods-receipts?${query}`; };
  const [rows, openOrders, count, summary] = await Promise.all([
    emptyOnMissingSchema(
    prisma.goodsReceipt.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        supplier: { select: { name: true } },
        purchaseOrder: { select: { orderNumber: true } },
        items: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      skip: (page - 1) * 25,
    }),
    "GoodsReceipt",
    ),
    prisma.purchaseOrder.findMany({
      where: { status: { in: ["APPROVED", "SENT", "PARTIALLY_RECEIVED"] } },
      include: {
        supplier: { select: { name: true } },
        warehouse: { select: { name: true } },
        items: {
          where: { remainingQuantity: { gt: 0 } },
          select: { productId: true, productName: true, sku: true, unit: true, remainingQuantity: true },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { expectedDeliveryDate: "asc" },
      take: 80,
    }),
    prisma.goodsReceipt.count({ where }),
    prisma.goodsReceipt.groupBy({ by: ["status", "discrepancyStatus"], where, _count: true }),
  ]);
  const receiverIds = [...new Set(rows.map(row => row.receivedById).filter((id): id is string => !!id))];
  const receivers = receiverIds.length ? await prisma.user.findMany({ where: { id: { in: receiverIds } }, select: { id: true, name: true } }) : [];
  const waiting = summary.filter(row => ["PENDING_MAPPING", "PENDING_RECEIPT", "IN_PROGRESS"].includes(row.status)).reduce((sum, row) => sum + row._count, 0);
  const discrepancy = summary.filter(row => row.discrepancyStatus !== "NONE").reduce((sum, row) => sum + row._count, 0);
  const completed = summary.filter(row => ["COMPLETED", "APPROVED"].includes(row.status)).reduce((sum, row) => sum + row._count, 0);

  return (
    <AppShell activeHref="/warehouse/goods-receipts" eyebrow="Merkez depo" title="Mal Kabuller">
      <div className="space-y-5">
        <GoodsReceiptForm
          submissionId={randomUUID()}
          orders={openOrders
            .filter((order) => order.items.length)
            .map((order) => ({
              id: order.id,
              orderNumber: order.orderNumber,
              supplierName: order.supplier.name,
              warehouseName: order.warehouse.name,
              items: order.items,
            }))}
        />
        <h2 className="text-lg font-semibold">Mal Kabul Geçmişi · {count}</h2>
        <form className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 text-sm font-semibold">Ara<input name="q" defaultValue={params.q} placeholder="Ürün, SKU, tedarikçi, belge" className="h-10 min-w-0 rounded-md border bg-white px-3 font-normal" /></label>
          <label className="grid gap-1 text-sm font-semibold">Başlangıç tarihi<input type="date" name="from" defaultValue={params.from} className="h-10 min-w-0 rounded-md border bg-white px-3" /></label>
          <label className="grid gap-1 text-sm font-semibold">Bitiş tarihi<input type="date" name="to" defaultValue={params.to} className="h-10 min-w-0 rounded-md border bg-white px-3" /></label>
          <label className="grid gap-1 text-sm font-semibold">Durum<select name="status" defaultValue={params.status ?? ""} className="h-10 rounded-md border bg-white px-3"><option value="">Tüm kayıtlar</option><option value="completed">Tamamlananlar</option><option value="waiting">Bekleyenler</option></select></label>
          <div className="flex items-center gap-3"><button className="h-10 rounded-md border px-4 font-semibold">Filtrele</button><Link href="/warehouse/goods-receipts" className="text-sm underline">Temizle</Link></div>
        </form>
        <section className="grid gap-3 md:grid-cols-3">
          <Metric title="Bekleyen" value={waiting} />
          <Metric title="Fark İncelemesi" value={discrepancy} />
          <Metric title="Tamamlanan" value={completed} />
        </section>
        <div className="grid gap-3">
          {rows.map((row) => (
            <Card key={row.id} className="shadow-none">
              <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap gap-2">
                    <Badge>{receiptStatusLabels[row.status] ?? "Diğer"}</Badge>
                    <Badge variant="secondary">{row.sourceSystem === "MANUAL" ? "Manuel" : row.sourceSystem === "PARASUT" ? "Paraşüt" : "Entegrasyon"}</Badge>
                    {row.discrepancyStatus !== "NONE" ? <Badge variant="outline">Miktar / hasar farkı</Badge> : null}
                  </div>
                  <p className="mt-2 break-all font-semibold">{receiptDocument(row)}</p>
                  <p className="text-sm text-[#65705f]">
                    {row.warehouse.name} · {row.supplier?.name ?? "Tedarikçi yok"} · {row.purchaseOrder?.orderNumber ?? "PO bağlantısı yok"} · Kalem: {row.items.length}
                  </p>
                  <p className="text-sm text-muted-foreground">Kabulü yapan: {receivers.find(user => user.id === row.receivedById)?.name ?? "Kaydedilmemiş"}</p>
                </div>
                <div className="flex shrink-0 items-center gap-4"><p className="text-sm text-[#65705f]">{dateTime(row.createdAt)}</p><Link href={`/warehouse/goods-receipts/${row.id}`} className="rounded-md border px-4 py-2 text-sm font-semibold">İncele</Link></div>
              </CardContent>
            </Card>
          ))}
          {!rows.length ? <Empty text="Aramanıza uygun mal kabul kaydı yok." /> : null}
        </div>
        <div className="flex gap-4 text-sm">{page > 1 && <Link href={pageUrl(page - 1)}>Önceki</Link>}{page * 25 < count && <Link href={pageUrl(page + 1)}>Sonraki</Link>}</div>
      </div>
    </AppShell>
  );
}

function Metric({ title, value }: { title: string; value: number }) {
  return (
    <Card className="shadow-none">
      <CardHeader><CardTitle className="text-sm text-[#65705f]">{title}</CardTitle></CardHeader>
      <CardContent><p className="text-2xl font-semibold">{value}</p></CardContent>
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-lg border border-dashed p-10 text-center text-sm text-[#65705f]">{text}</p>;
}
