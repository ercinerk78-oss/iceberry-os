import { AppShell } from "@/components/app-shell";
import { OrderForm } from "@/components/orders/order-form";
import { DraftListControls, DraftListProvider } from "@/components/orders/draft-list-controls";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { TICIMAX_IMPORT_UNIT } from "@/lib/product-import";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import Link from "next/link";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { emptyDraftValues, type DraftRecord } from "@/lib/order-draft";
import { notFound } from "next/navigation";
import { isEvaluationExcludedHotel } from "@/lib/branch-evaluation-eligibility";
import { customerGroupLabels, orderCustomerGroup, type CustomerGroup } from "@/lib/order-customer-group";
import { money, ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";

export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ draft?: string; new?: string; customer?: string; group?: string; page?: string }> }) {
  const user = await requirePermission("orders");
  const params = await searchParams;
  if (params.draft && !z.uuid().safeParse(params.draft).success) notFound();
  const draftId = params.new ? randomUUID() : params.draft || randomUUID();
  const selectedDraft = await prisma.franchiseOrder.findUnique({ where: { id: draftId, orderType: { in: ["FRANCHISE_SALE", "EXTERNAL_SALE"] } }, select: {
    orderType: true, salesCustomerId: true,
    id: true, orderNumber: true, draftVersion: true, status: true, warehouseDraftStage: true, warehouseId: true, franchiseeId: true, branchId: true, invoicePreference: true, notes: true, requestedDeliveryDate: true, updatedAt: true,
    items: { select: { productId: true, quantity: true, unitPrice: true, manualShortShipment: true, manualMissingQuantity: true } },
  } });
  const [warehouse, owners, standaloneBranches, products, customers] = await Promise.all([
    prisma.warehouse.findFirst({
      where: { isActive: true, id: selectedDraft?.warehouseId },
      select: { id: true },
    }),
    prisma.franchisee.findMany({
      where: { archivedAt: null },
      select: {
        id: true,
        companyName: true,
        branches: {
          where: { archivedAt: null },
          select: { id: true, branchName: true, concept: true, conceptType: true },
          orderBy: { branchName: "asc" },
        },
      },
      orderBy: { companyName: "asc" },
    }),
    prisma.branch.findMany({
      where: { archivedAt: null, OR: [{ franchiseeId: null }, { franchisee: { archivedAt: { not: null } } }] },
      select: { id: true, branchName: true, concept: true, conceptType: true },
      orderBy: { branchName: "asc" },
    }),
    prisma.product.findMany({
      where: { OR: [{ isActive: true, archivedAt: null }, { id: { in: selectedDraft?.items.map(item => item.productId) ?? [] } }] },
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        salePrice: true,
        currency: true,
        vatRate: true,
        isActive: true,
        archivedAt: true,
        units: { where: { code: TICIMAX_IMPORT_UNIT }, select: { conversionFactor: true } },
        stocks: { select: { warehouseId: true, availableQuantity: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.salesCustomer.findMany({ where: { OR: [{ isActive: true }, ...(selectedDraft?.salesCustomerId ? [{ id: selectedDraft.salesCustomerId }] : [])] }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const drafts = await prisma.franchiseOrder.findMany({ where: { status: "DRAFT", orderType: { in: ["FRANCHISE_SALE", "EXTERNAL_SALE"] } }, take: 50, orderBy: { updatedAt: "desc" }, select: {
    orderType: true, customerName: true,
    id: true, orderNumber: true, draftVersion: true, status: true, warehouseDraftStage: true, updatedAt: true, grandTotal: true, currency: true, branch: { select: { branchName: true, concept: true, conceptType: true } }, franchisee: { select: { companyName: true } }, _count: { select: { items: true } },
  } });
  const group = Object.hasOwn(customerGroupLabels, params.group ?? "") ? params.group as CustomerGroup : undefined;
  const hotelIds = group && group !== "retail" ? (await prisma.branch.findMany({ select: { id: true, branchName: true, concept: true, conceptType: true } })).filter(isEvaluationExcludedHotel).map(branch => branch.id) : [];
  const page = Math.max(1, Math.min(100000, Math.floor(Number(params.page) || 1)));
  const historyWhere = { status: { notIn: ["DRAFT", "DRAFT_CANCELLED"] }, orderType: group === "retail" ? "EXTERNAL_SALE" : group ? "FRANCHISE_SALE" : { in: ["FRANCHISE_SALE", "EXTERNAL_SALE"] }, ...(group === "hotel" ? { branchId: { in: hotelIds } } : group === "franchise" ? { OR: [{ branchId: null }, { branchId: { notIn: hotelIds } }] } : {}) };
  const [history, historyCount] = await Promise.all([
    prisma.franchiseOrder.findMany({ where: historyWhere, orderBy: { updatedAt: "desc" }, take: 25, skip: (page - 1) * 25, select: { id: true, orderNumber: true, orderType: true, customerName: true, status: true, grandTotal: true, currency: true, branch: { select: { branchName: true, concept: true, conceptType: true } }, franchisee: { select: { companyName: true } } } }),
    prisma.franchiseOrder.count({ where: historyWhere }),
  ]);
  const initialValues = emptyDraftValues();
  if (!selectedDraft && params.customer && customers.some(customer => customer.id === params.customer)) {
    initialValues.orderType = "EXTERNAL_SALE";
    initialValues.salesCustomerId = params.customer;
  }
  if (selectedDraft) {
    initialValues.orderType = selectedDraft.orderType === "EXTERNAL_SALE" ? "EXTERNAL_SALE" : "FRANCHISE_SALE";
    initialValues.salesCustomerId = selectedDraft.salesCustomerId ?? "";
    initialValues.unitPrices = Object.fromEntries(selectedDraft.items.map(item => [item.productId, item.unitPrice]));
    initialValues.cart = Object.fromEntries(selectedDraft.items.map(item => [item.productId, item.quantity]));
    initialValues.shortages = Object.fromEntries(selectedDraft.items.map(item => [item.productId, item.manualShortShipment]));
    initialValues.shortageQuantities = Object.fromEntries(selectedDraft.items.filter(item => item.manualMissingQuantity != null).map(item => [item.productId, item.manualMissingQuantity!]));
    initialValues.baseMode = Object.fromEntries(selectedDraft.items.map(item => {
      const factor = products.find(product => product.id === item.productId)?.units[0]?.conversionFactor ?? 1;
      return [item.productId, Math.abs(item.quantity / factor - Math.round(item.quantity / factor)) > 1e-8];
    }));
    initialValues.franchiseeId = selectedDraft.franchiseeId || "";
    initialValues.branchId = selectedDraft.branchId || "";
    initialValues.notes = selectedDraft.notes || "";
    initialValues.requestedDeliveryDate = selectedDraft.requestedDeliveryDate?.toISOString().slice(0, 10) || "";
    initialValues.invoicePreference = ["CREATE_PARASUT_INVOICE", "NOT_REQUIRED"].includes(selectedDraft.invoicePreference) ? selectedDraft.invoicePreference as typeof initialValues.invoicePreference : "CREATE_LATER";
  }
  const initialRecord: DraftRecord | null = selectedDraft ? { id: selectedDraft.id, version: selectedDraft.draftVersion, orderNumber: selectedDraft.orderNumber, status: selectedDraft.status, warehouseDraftStage: selectedDraft.warehouseDraftStage, updatedAt: selectedDraft.updatedAt.toISOString() } : null;

  return (
    <AppShell activeHref="/orders" eyebrow="Depo ve Lojistik" title="Müşteri Siparişleri">
      <DraftListProvider>
      <section className="mb-6 space-y-3 border-b pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-gray-950">Sipariş Taslakları</h2><div className="flex gap-4"><Link href="/orders/external/customers" className="text-sm font-medium underline">Perakende Müşterileri</Link><Link href="/orders?new=1" className="text-sm font-medium underline">Yeni Taslak</Link></div></div>
        <div className="max-h-72 overflow-auto border">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="sticky top-0 bg-muted text-gray-950"><tr>{["Düzenle", "Müşteri / Şube", "Ürün Kalemi", "Depo Aşaması", "Son Güncelleme", "Hazırlık Durumu", "Merkez Onayı"].map((label, index) => <th key={index} className="p-3 font-bold">{label}</th>)}</tr></thead>
            <tbody>{drafts.map(draft => <tr key={draft.id} className={`border-t ${draft.id === draftId ? "bg-muted/50" : ""}`}>
              <td className="p-3"><Link href={`/orders?draft=${draft.id}`} aria-label={`${draft.branch?.branchName || draft.franchisee?.companyName || draft.orderNumber} taslağını düzenle`} className="font-medium underline">Düzenle</Link></td>
              <td className="p-3">{draft.orderType === "EXTERNAL_SALE" ? draft.customerName : draft.branch?.branchName || draft.franchisee?.companyName || "Müşteri seçilmedi"}<span className="block text-xs text-muted-foreground">{customerGroupLabels[orderCustomerGroup(draft)]}</span></td>
              <td className="p-3">{draft._count.items}</td><td className="p-3">Taslak</td>
              <td className="p-3">{new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(draft.updatedAt)}</td>
              <DraftListControls record={{ id: draft.id, version: draft.draftVersion, orderNumber: draft.orderNumber, status: draft.status, warehouseDraftStage: draft.warehouseDraftStage, updatedAt: draft.updatedAt.toISOString() }} canManage={hasPermissionWithOverrides(user.role, "warehouse", user.permissions)} isOpen={draft.id === draftId} />
            </tr>)}{!drafts.length ? <tr><td colSpan={7} className="p-4 text-muted-foreground">Kayıtlı sipariş taslağı yok.</td></tr> : null}</tbody>
          </table>
        </div>
      </section>
      {!warehouse ? (
        <p>Aktif depo bulunamadı.</p>
      ) : (
        <OrderForm
          key={draftId}
          draftId={draftId}
          userId={user.id}
          initialValues={initialValues}
          initialRecord={initialRecord}
          canViewCenter={hasPermissionWithOverrides(user.role, "order_admin", user.permissions)}
          warehouseId={warehouse.id}
          customers={customers}
          branchKinds={Object.fromEntries([...owners.flatMap(owner => owner.branches), ...standaloneBranches].map(branch => [branch.id, isEvaluationExcludedHotel(branch) ? "Otel" : "Franchise Şube"]))}
          standaloneBranches={standaloneBranches}
          owners={owners.map((owner) => ({
            id: owner.id,
            companyName: owner.companyName,
            branches: owner.branches.map((branch) => ({ id: branch.id, branchName: branch.branchName })),
          }))}
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            salePrice: product.salePrice,
            currency: product.currency,
            vatRate: product.vatRate,
            unavailable: !product.isActive || !!product.archivedAt,
            salesUnitFactor: product.units[0]?.conversionFactor ?? 1,
            available: product.stocks.find((stock) => stock.warehouseId === warehouse.id)?.availableQuantity ?? 0,
          }))}
        />
      )}
      </DraftListProvider>
      <section className="mt-8 space-y-3 border-t pt-5">
        <h2 className="text-lg font-bold">Sipariş Geçmişi · {historyCount}</h2>
        <form className="flex flex-wrap gap-2"><label className="grid gap-1 text-sm font-semibold">Müşteri türü<select name="group" defaultValue={group ?? ""} className="h-10 rounded border bg-white px-3"><option value="">Tüm müşteriler</option>{Object.entries(customerGroupLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><button className="self-end rounded border px-4 py-2">Filtrele</button></form>
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr>{["Sipariş", "Müşteri", "Tür", "Durum", "Tutar", "İşlem"].map(label => <th key={label} className="border-b p-3">{label}</th>)}</tr></thead><tbody>{history.map(order => <tr key={order.id}><td className="border-b p-3">{order.orderNumber}</td><td className="border-b p-3">{order.customerName || order.branch?.branchName || order.franchisee?.companyName || "-"}</td><td className="border-b p-3">{customerGroupLabels[orderCustomerGroup(order)]}</td><td className="border-b p-3">{warehouseLabel(ORDER_STATUSES, order.status)}</td><td className="border-b p-3">{money(order.grandTotal, order.currency)}</td><td className="border-b p-3">{order.orderType === "EXTERNAL_SALE" ? <Link className="underline" href={`/orders/external/${order.id}`}>İncele</Link> : hasPermissionWithOverrides(user.role, "order_admin", user.permissions) ? <Link className="underline" href={`/orders/admin/${order.id}`}>İncele</Link> : "-"}</td></tr>)}</tbody></table>{!history.length && <p className="p-4 text-sm">Sipariş bulunamadı.</p>}</div>
        <div className="flex gap-4 text-sm">{page > 1 && <Link href={`/orders?group=${group ?? ""}&page=${page - 1}`}>Önceki</Link>}{page * 25 < historyCount && <Link href={`/orders?group=${group ?? ""}&page=${page + 1}`}>Sonraki</Link>}</div>
      </section>
    </AppShell>
  );
}
