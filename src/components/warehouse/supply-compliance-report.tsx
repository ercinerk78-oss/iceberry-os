import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { ComplianceRow } from "@/lib/supply-compliance-report";

export const complianceStatusLabels: Record<ComplianceRow["status"], string> = {
  SUFFICIENT: "Hedef karşılandı", BELOW_TARGET: "Hedef altında", MISSING_DATA: "Veri doğrulanmalı", IN_PROGRESS: "Dönem devam ediyor", PROVISIONAL: "Ön değerlendirme",
};
const statusStyle = { SUFFICIENT: "bg-emerald-100 text-emerald-900", BELOW_TARGET: "bg-rose-100 text-rose-900", MISSING_DATA: "bg-amber-100 text-amber-900", IN_PROGRESS: "bg-gray-100 text-gray-800", PROVISIONAL: "bg-cyan-100 text-cyan-900" };
function amount(value: string | null, currency: string | null) {
  if (value === null || !currency) return "—";
  return `${Number(value).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}
export function SupplyComplianceReport({ rows }: { rows: ComplianceRow[] }) {
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Şube Ciro ve Merkez Alım Karşılaştırması</h2>
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[1100px] text-left text-sm">
        <thead className="bg-[#f1f4ef]"><tr>{["Şube", "İki aylık ciro (KDV dahil)", "Merkez alımı (KDV dahil)", "Alım / Ciro", "Hedef alım (%27)", "Hedefe kalan", "Durum"].map(label => <th className="px-4 py-3 font-semibold" key={label}>{label}</th>)}</tr></thead>
        <tbody className="divide-y">{rows.map(row => <tr key={row.branchId} className={row.status === "BELOW_TARGET" ? "bg-rose-50/50" : ""}>
          <td className="px-4 py-3"><Link href={`/branches/${row.branchId}`} className="font-semibold hover:underline">{row.branchName}</Link><p className="text-xs text-muted-foreground">{row.city}</p></td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{amount(row.grossRevenue, row.currency)}</td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{amount(row.grossPurchases, row.currency)}</td>
          <td className="px-4 py-3 font-semibold tabular-nums">{row.actualRatio === null ? "—" : `%${Number(row.actualRatio).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`}</td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{amount(row.expectedAmount, row.currency)}</td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{amount(row.shortfall, row.currency)}</td>
          <td className="min-w-60 px-4 py-3"><Badge className={statusStyle[row.status]}>{complianceStatusLabels[row.status]}</Badge>{row.issues.map(issue => <p key={issue} className="mt-1 max-w-sm text-xs text-muted-foreground">{issue}</p>)}</td>
        </tr>)}{!rows.length ? <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Bu filtreye uygun şube bulunamadı.</td></tr> : null}</tbody>
      </table>
    </div>
  </section>;
}
