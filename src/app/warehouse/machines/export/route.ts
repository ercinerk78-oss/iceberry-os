import { machineContext } from "@/lib/machines/service";
import { prisma } from "@/lib/prisma";
import { locationLabels, technicalLabels, transferLabels } from "@/lib/machines/domain";
import { matchesMachineTechnicalGroup } from "@/lib/dashboard-drilldown";
export const dynamic = "force-dynamic";
function cell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return `"${text.replaceAll('"', '""')}"`;
}
export async function GET(request: Request) {
  const { where, access } = await machineContext();
  if (new URL(request.url).searchParams.has("template")) return new Response("\uFEFF" + ["Makine Kodu", "Makine Adı", "Marka", "Model", "Seri Numarası", "Konum Türü", "Konum ID", "Konum Adı", "Adres", "Teknik Durum", "Açıklama"].map(cell).join(","), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="makine-ice-aktarim-sablonu.csv"', "Cache-Control": "private, no-store" } });
  const params = new URL(request.url).searchParams;
  const history = params.get("history") === "transfers";
  if (history && access.scoped) return Response.json({ message: "Bu rapor merkez yönetimine açıktır." }, { status: 403 });
  const machines = (await prisma.machineAsset.findMany({ where, include: { currentBranch: { select: { city: true } }, transfers: { orderBy: { createdAt: "desc" } } }, orderBy: { assetCode: "asc" } })).filter(machine =>
    (!params.get("hotel") || machine.currentBranchId === params.get("hotel")) && (!params.get("city") || machine.currentBranch?.city === params.get("city")) &&
    (!params.get("technicalStatus") || machine.technicalStatus === params.get("technicalStatus")) && matchesMachineTechnicalGroup(machine.technicalStatus, params.get("technicalGroup") ?? undefined) && (!params.get("locationType") || machine.currentLocationType === params.get("locationType")) &&
    (!params.get("q") || [machine.assetCode, machine.name, machine.brand, machine.model, machine.serialNumber ?? ""].join(" ").toLocaleLowerCase("tr-TR").includes(params.get("q")!.toLocaleLowerCase("tr-TR"))));
  const rows = history ? [["Makine Kodu", "Eski Konum", "Hedef Konum", "Durum", "Çıkış", "Teslim", "Gerekçe"],
    ...machines.flatMap(m => m.transfers.map(t => [m.assetCode, (t.fromLocation as { label: string }).label, (t.toLocation as { label: string }).label, transferLabels[t.status], t.dispatchedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), t.receivedAt?.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }) ?? "", t.notes ?? ""]))] :
    [["Makine Kodu", "Makine Adı", "Marka", "Model", "Seri Numarası", "Teknik Durum", "Konum Türü", "Konum"],
      ...machines.map(m => [m.assetCode, m.name, m.brand, m.model, m.serialNumber ?? "", technicalLabels[m.technicalStatus], locationLabels[m.currentLocationType], m.currentLocationLabel])];
  return new Response("\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="konsinye-makineler-${history ? "transferler-" : ""}${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
}
