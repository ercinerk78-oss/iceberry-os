import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { inspectRequestedTestOrders } from "@/lib/test-order-cleanup";
import { REQUESTED_TEST_ORDERS } from "@/lib/test-order-cleanup-policy";
import { AppShell } from "@/components/app-shell";
import { deleteTestOrders } from "./actions";

export const dynamic = "force-dynamic";
export default async function TestCleanup({ searchParams }: { searchParams: Promise<{ deleted?: string; blocked?: string }> }) {
  const user = await requirePermission("order_admin");
  if (user.role !== "GENERAL_MANAGER") notFound();
  const params = await searchParams;
  const entries = await inspectRequestedTestOrders();
  const safe = entries.length > 0 && entries.every(entry => !entry.block);
  return <AppShell activeHref="/orders/admin" title="Deneme Siparişlerini Temizle" eyebrow="Merkez sipariş yönetimi">
    <div className="space-y-4">
      {params.deleted !== undefined && <p role="status">Silinen deneme siparişi: {params.deleted}. Stok değiştirilmedi.</p>}
      {params.blocked && <p role="alert">Silme engellendi. Hiçbir sipariş değiştirilmedi. Bağlı işlemleri kontrol edin.</p>}
      <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Sipariş</th><th>Durum</th><th>Kontrol sonucu</th></tr></thead>
        <tbody>{REQUESTED_TEST_ORDERS.map(number => {
          const entry = entries.find(value => value.order.orderNumber === number);
          return <tr key={number}><td className="py-3">{number}</td><td>{entry?.order.status === "CANCELLED" ? "İptal Edildi" : entry?.order.status === "REJECTED" ? "Reddedildi" : entry ? "Kontrol Gerekli" : "Kayıt yok"}</td>
            <td>{entry ? entry.block ?? "Stok, sevkiyat ve fatura bağlantısı yok; silinebilir." : "Sistemde bulunmuyor."}</td></tr>;
        })}</tbody></table></div>
      {safe && <form action={deleteTestOrders} className="space-y-4">
        <label className="flex items-start gap-2"><input type="checkbox" name="confirmation" value="DELETE_FOUR_TEST_ORDERS" required />
          Bu dört deneme siparişinin kalıcı silinmesini onaylıyorum. İşlem geri alınamaz; silme denetim kaydı korunur.</label>
        <button className="rounded bg-red-700 px-4 py-2 font-semibold text-white">Deneme Siparişlerini Kalıcı Sil</button>
      </form>}
    </div>
  </AppShell>;
}
