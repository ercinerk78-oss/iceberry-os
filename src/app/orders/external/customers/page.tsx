import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { SalesCustomerForm } from "@/components/orders/sales-customer-form";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; edit?: string }> }) {
  await requirePermission("orders");
  const { q, edit } = await searchParams;
  const [customers, selected] = await Promise.all([
    prisma.salesCustomer.findMany({ where: q ? { OR: [{ name: { contains: q.slice(0, 200), mode: "insensitive" } }, { taxNumber: { contains: q.slice(0, 20) } }, { phone: { contains: q.slice(0, 40) } }] } : {}, orderBy: { name: "asc" }, take: 100 }),
    edit ? prisma.salesCustomer.findUnique({ where: { id: edit } }) : null,
  ]);
  return <AppShell activeHref="/orders" eyebrow="Müşteri Siparişleri" title="Perakende Müşterileri">
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3"><Link href="/orders" className="text-sm font-semibold underline">Siparişlere Dön</Link><Link href="/orders/external/customers" className="text-sm font-semibold underline">Yeni Perakende Müşterisi</Link></div>
      <section className="border-b pb-5"><h2 className="mb-3 font-semibold">{selected ? "Müşteriyi Düzenle" : "Yeni Müşteri"}</h2><SalesCustomerForm key={selected?.id ?? "new"} customer={selected} /></section>
      <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Müşteri, vergi numarası veya telefon ara" aria-label="Müşteri ara" className="h-10 min-w-0 flex-1 rounded-md border px-3" /><button className="rounded-md border px-4">Ara</button></form>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Müşteri", "Telefon", "İl", "Durum", "İşlem"].map(t => <th className="border-b p-3" key={t}>{t}</th>)}</tr></thead><tbody>{customers.map(c => <tr key={c.id}><td className="border-b p-3 font-medium">{c.name}</td><td className="border-b p-3">{c.phone ?? "-"}</td><td className="border-b p-3">{c.city ?? "-"}</td><td className="border-b p-3">{c.isActive ? "Aktif" : "Pasif"}</td><td className="border-b p-3"><Link className="underline" href={`/orders/external/customers?edit=${c.id}`}>Düzenle</Link></td></tr>)}</tbody></table>{!customers.length && <p className="p-6 text-sm">Müşteri bulunamadı.</p>}</div>
    </div>
  </AppShell>;
}
