import { AppShell } from "@/components/app-shell";
import { OrderTable } from "@/components/orders/order-table";
import { prisma } from "@/lib/prisma";
import { containsInsensitive } from "@/lib/search";
import { ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";
import { requireOrderShortagePermission } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AdminOrders({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const params = await searchParams;
  const user = await requireOrderShortagePermission();
  const canApprove = hasPermissionWithOverrides(user.role, "order_admin", user.permissions);
  const orders = await prisma.franchiseOrder.findMany({
    where: {
      status: params.status && !["DRAFT", "DRAFT_CANCELLED"].includes(params.status) ? params.status : { notIn: ["DRAFT", "DRAFT_CANCELLED"] },
      OR: params.q
        ? [{ orderNumber: containsInsensitive(params.q) }, { customerName: containsInsensitive(params.q) }, { franchisee: { companyName: containsInsensitive(params.q) } }, { branch: { branchName: containsInsensitive(params.q) } }]
        : undefined,
    },
    select: {
      id: true,
      orderType: true,
      customerName: true,
      orderNumber: true,
      status: true,
      invoiceStatus: true,
      grandTotal: true,
      currency: true,
      createdAt: true,
      franchisee: { select: { companyName: true } },
      branch: { select: { branchName: true } },
      items: { select: { id: true, quantity: true, productName: true, unit: true, manualShortShipment: true, manualMissingQuantity: true, shortShipmentResolvedAt: true, shippedQuantity: true, shipmentBackorders: { select: { status: true, outstandingQuantity: true } }, sourceSubstitutions: { where: { status: { in: ["WAITING", "COMPLETED"] } }, select: { status: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <AppShell activeHref="/orders/admin" eyebrow="Merkez sipariş yönetimi" title="Siparişler">
      <div className="space-y-4">
        <form className="flex flex-wrap gap-2 rounded-lg border bg-white p-3">
          <input
            name="q"
            defaultValue={params.q}
            placeholder="Sipariş no veya şube grubu ara"
            aria-label="Sipariş veya müşteri ara"
            className="h-10 w-full min-w-0 rounded-lg border px-3 sm:w-64"
          />
          <select name="status" aria-label="Sipariş durumu" defaultValue={params.status} className="h-10 min-w-0 flex-1 rounded-lg border px-3 sm:flex-none">
            <option value="">Tüm durumlar</option>
            {ORDER_STATUSES.filter(([value]) => !["DRAFT", "DRAFT_CANCELLED"].includes(value)).map(([value]) => (
              <option key={value} value={value}>
                {warehouseLabel(ORDER_STATUSES, value)}
              </option>
            ))}
          </select>
          <button className="h-10 rounded-lg bg-[#17201b] px-4 text-white">Filtrele</button>
        </form>
        <OrderTable orders={orders} admin canApprove={canApprove} />
      </div>
    </AppShell>
  );
}
