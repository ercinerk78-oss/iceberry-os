import Link from "next/link";
import { orderShortageState, type TrackedShortage } from "@/lib/order-shortage-tracking";
import { CompleteOrderShortageButton } from "@/components/orders/complete-order-shortage-button";

import { OrderApprovalButton } from "@/components/orders/order-approval-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dateTime, money, ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";

type Row = {
  id: string;
  orderNumber: string;
  status: string;
  invoiceStatus: string;
  orderType?: string;
  customerName?: string | null;
  grandTotal: number;
  currency: string;
  createdAt: Date;
  franchisee: { companyName: string } | null;
  branch: { branchName: string } | null;
  items: (TrackedShortage & { id?: string; productName?: string; unit?: string; sourceSubstitutions?: { status: string }[] })[];
};

export function OrderTable({ orders, admin = false, canApprove = admin }: { orders: Row[]; admin?: boolean; canApprove?: boolean }) {
  const headers = admin
    ? ["Şube / Müşteri", "Durum", "Kalem", "Sipariş", "Tutar", "Tarih", "İşlem"]
    : ["Sipariş", "Şube / Müşteri", "Durum", "Kalem", "Tutar", "Tarih", "İşlem"];
  const cellClass = admin
    ? "block min-w-0 break-words px-2 py-1 align-top before:mb-0.5 before:block before:text-[11px] before:font-semibold before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:px-2.5 md:py-2.5 md:before:hidden"
    : "p-3";
  return (
    <div className={`overflow-x-auto border bg-white ${admin ? "rounded-lg" : "rounded-xl"}`}>
      <table className={admin ? "block w-full text-sm md:table md:min-w-[720px]" : "w-full min-w-[850px] text-sm"}>
        <thead className={`bg-[#f1f4ef] text-left ${admin ? "hidden md:table-header-group" : ""}`}>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className={admin ? "px-2.5 py-2" : "p-3"}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={admin ? "block md:table-row-group" : undefined}>
          {orders.map((order) => (
            <tr key={order.id} className={`border-t ${admin ? "grid grid-cols-2 gap-x-3 py-2 md:table-row md:py-0" : ""} ${order.items.some((item) => orderShortageState(item) === "open") ? "bg-rose-50" : ""}`}>
              {!admin ? <td className="p-3 font-semibold">{order.orderNumber}</td> : null}
              <td data-label="Şube / Müşteri" className={`${cellClass} ${admin ? "col-span-2 md:max-w-[220px]" : ""}`}>
                {order.customerName ?? order.franchisee?.companyName ?? order.branch?.branchName ?? "Şube belirtilmedi"}
                {(!admin || order.orderType === "EXTERNAL_SALE" || (order.branch?.branchName && order.branch.branchName !== (order.customerName ?? order.franchisee?.companyName ?? order.branch.branchName))) ? <div className="text-xs text-[#65705f]">{order.orderType === "EXTERNAL_SALE" ? "Harici Satış" : order.branch?.branchName ?? "Genel"}</div> : null}
              </td>
              <td data-label="Durum" className={cellClass}>
                <Badge variant="outline" className={admin ? "max-w-full whitespace-normal text-left" : undefined}>{warehouseLabel(ORDER_STATUSES, order.status)}</Badge>
                <div className="mt-1 text-xs">Fatura: {order.invoiceStatus}</div>
              </td>
              <td data-label="Kalem" className={`${cellClass} ${admin ? "md:max-w-[190px]" : ""} ${admin && order.items.some(item => orderShortageState(item) !== "none") ? "col-span-2" : ""}`}>
                {order.items.length} / {order.items.reduce((total, item) => total + item.quantity, 0)} ürün
                {order.items.filter((item) => orderShortageState(item) !== "none").map((item,index) => (
                  <div key={item.id ?? index} className={`mt-1 max-w-sm text-sm font-semibold ${orderShortageState(item) === "open" ? "text-rose-700" : "text-emerald-700"}`}>
                    {item.productName ?? "Ürün"} · Sipariş: {item.quantity} · Eksik: {item.manualMissingQuantity ?? "Belirtilmedi"} {item.unit ?? ""}
                    {orderShortageState(item) === "completed" ? <p>{item.sourceSubstitutions?.some(plan => plan.status === "COMPLETED") ? "Muadil ürünle tamamlandı" : "Eksik Sevk Tamamlandı"}</p> : orderShortageState(item) === "cancelled" ? <p>Eksik sevk iptal edildi</p> : admin && canApprove && item.id ? <CompleteOrderShortageButton orderId={order.id} itemId={item.id} hasPendingSubstitution={item.sourceSubstitutions?.some(plan => plan.status === "WAITING")} /> : null}
                  </div>
                ))}
              </td>
              {admin ? <td data-label="Sipariş" className={`${cellClass} font-semibold md:max-w-[130px]`}>{order.orderNumber}</td> : null}
              <td data-label="Tutar" className={`${cellClass} tabular-nums`}>{money(order.grandTotal, order.currency)}</td>
              <td data-label="Tarih" className={cellClass}>{dateTime(order.createdAt)}</td>
              <td data-label="İşlem" className={cellClass}>
                <div className={`flex gap-1 ${admin ? "flex-wrap" : ""}`}>
                  <Button asChild size="sm" variant="outline">
                    <Link href={admin ? `/orders/admin/${order.id}` : `/warehouse/orders/${order.id}`}>İncele</Link>
                  </Button>
                  {admin && canApprove && order.status === "SUBMITTED" ? (
                    <OrderApprovalButton orderId={order.id} />
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
          {!orders.length ? (
            <tr className={admin ? "block md:table-row" : undefined}>
              <td colSpan={7} className={`${admin ? "block p-5 md:table-cell" : "p-10"} text-center text-[#65705f]`}>
                Kayıt bulunamadı.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
