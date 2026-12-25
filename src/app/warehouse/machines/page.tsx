import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { prisma } from "@/lib/prisma";
import { machineContext, machineLocations } from "@/lib/machines/service";
import { locationLabels, technicalLabels, transferLabels, transferReasons } from "@/lib/machines/domain";
import { MachineCreateForm, MachineCommandForm } from "@/components/machines/machine-forms";
import { MachineServiceForm, MachineCategoryForm } from "@/components/machines/machine-service-forms";
import { faultStatusLabels, outcomeLabels, serviceKindLabels, severityLabels, serviceStatistics } from "@/lib/machines/fault-domain";
import { MachineFiles, MachineAlertSettings, MachineAlertControls } from "@/components/machines/machine-files-alerts";
import { attachmentInScope } from "@/lib/machines/file-domain";
import { refreshMachineAlertsForUser } from "@/lib/machines/alert-service";
import { defaultMachineAlerts } from "@/lib/machines/alert-domain";
import { reportError } from "@/lib/error-reporting";
import { MachineCostReport } from "@/components/machines/machine-cost-report";
import { matchesMachineTechnicalGroup } from "@/lib/dashboard-drilldown";

export const dynamic = "force-dynamic";
type Params = { id?: string; q?: string; hotel?: string; city?: string; technicalStatus?: string; technicalGroup?: string; locationType?: string; costYear?: string };
const when = (value: Date | null) => value ? value.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }) : "-";

export default async function MachinesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const context = await machineContext();
  let alertWarning = "";
  try { await refreshMachineAlertsForUser(context.user); } catch (error) { const ref = reportError("MACHINE_ALERT_PAGE_REFRESH_FAILED", error); alertWarning = `Bildirimler güncellenemedi. Referans: ${ref}`; }
  const params = await searchParams;
  const allOptions = await machineLocations();
  const allowedBranchIds = context.branchIds;
  const categories = await prisma.machineFaultCategory.findMany({ orderBy: { name: "asc" } });
  const alertConfig = await prisma.machineAlertConfig.findUnique({ where: { id: "default" } }) ?? defaultMachineAlerts;
  const options = { hotels: allOptions.hotels.filter(h => !allowedBranchIds || allowedBranchIds.includes(h.id)), warehouses: context.access.scoped ? [] : allOptions.warehouses };
  const base = await prisma.machineAsset.findMany({ where: context.where,
    include: { currentBranch: { select: { city: true } }, activities: { orderBy: { createdAt: "desc" }, take: 1 }, faults: { where: { kind: "FAULT", ...(context.branchIds ? { branchIdAtFault: { in: context.branchIds } } : {}) }, select: { reportedAt: true }, orderBy: { reportedAt: "desc" } } }, orderBy: { assetCode: "asc" } });
  const rows = base.filter(machine => (!params.q || [machine.assetCode, machine.brand, machine.model, machine.name, machine.serialNumber ?? ""].join(" ").toLocaleLowerCase("tr-TR").includes(params.q.toLocaleLowerCase("tr-TR"))) &&
    (!params.hotel || machine.currentBranchId === params.hotel) && (!params.city || machine.currentBranch?.city === params.city) &&
    (!params.technicalStatus || machine.technicalStatus === params.technicalStatus) && matchesMachineTechnicalGroup(machine.technicalStatus, params.technicalGroup) && (!params.locationType || machine.currentLocationType === params.locationType));
  const detail = params.id ? await prisma.machineAsset.findFirst({ where: { AND: [context.where, { id: params.id }] }, include: {
    placements: { where: context.branchIds ? { branchId: { in: context.branchIds } } : {}, orderBy: { startedAt: "desc" } },
    transfers: { where: context.access.scoped ? { id: { in: [] } } : {}, orderBy: { createdAt: "desc" } },
    activities: { where: context.access.scoped ? { id: { in: [] } } : {}, orderBy: { createdAt: "desc" } },
    faults: { where: context.branchIds ? { branchIdAtFault: { in: context.branchIds } } : {}, orderBy: { reportedAt: "desc" } },
    attachments: { select: { id: true, originalName: true, mimeType: true, size: true, faultId: true, fault: { select: { branchIdAtFault: true } } }, orderBy: { createdAt: "desc" } },
  } }) : null;
  if (params.id && !detail) notFound();
  const costMachines = await prisma.machineAsset.findMany({
    where: { AND: [context.where, { id: { in: detail ? [detail.id] : rows.map(row => row.id) } }] },
    select: { id: true, assetCode: true, name: true, faults: {
      where: context.branchIds ? { branchIdAtFault: { in: context.branchIds } } : {},
      select: { id: true, kind: true, status: true, repairCost: true, currency: true, repairedAt: true, closedAt: true },
    } }, orderBy: { assetCode: "asc" },
  });
  const actorIds = [...new Set([...(detail?.activities.map(a => a.actorId) ?? []), ...(detail?.faults.flatMap(f => [f.createdById, ...(f.closedById ? [f.closedById] : [])]) ?? [])])];
  const actors = actorIds.length ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }) : [];
  const actorNames = new Map(actors.map(actor => [actor.id, actor.name]));
  const stats = detail ? serviceStatistics(detail.faults) : null;
  const visibleFiles = (detail?.attachments ?? []).filter(file => attachmentInScope(file, context.branchIds));
  const notifications = await prisma.notification.findMany({ where: { userId: context.user.id, type: "MACHINE_ALERT", status: { in: ["UNREAD", "READ"] }, entityId: { in: base.map(m => m.id) } }, orderBy: { createdAt: "desc" }, take: 100 });
  const metricBase = base.filter(machine => (!params.hotel || machine.currentBranchId === params.hotel) && (!params.city || machine.currentBranch?.city === params.city));
  const count = (field: "currentLocationType" | "technicalStatus", value: string) => metricBase.filter(machine => machine[field] === value).length;
  const cards = [["Toplam Makine", metricBase.length, ""], ["Otellerde Bulunan", count("currentLocationType", "HOTEL"), "locationType=HOTEL"], ["Merkez Depodaki", count("currentLocationType", "WAREHOUSE"), "locationType=WAREHOUSE"],
    ["Arızalı", count("technicalStatus", "FAULTY"), "technicalStatus=FAULTY"], ["Teknik Serviste", count("currentLocationType", "SERVICE"), "locationType=SERVICE"], ["Transferde", count("currentLocationType", "IN_TRANSIT"), "locationType=IN_TRANSIT"], ["Çalışır Durumdaki", count("technicalStatus", "WORKING"), "technicalStatus=WORKING"]];
  const reportParams = new URLSearchParams();
  for (const key of ["q", "hotel", "city", "technicalStatus", "technicalGroup", "locationType"] as const) if (params[key]) reportParams.set(key, params[key]!);
  return <AppShell activeHref="/warehouse/machines" title="Konsinye Makineler" eyebrow="Iceberry demirbaş envanteri">
    <div className="space-y-5">
      <details><summary className="cursor-pointer py-2 font-semibold">Makine Bildirimleri ({notifications.filter(n => n.status === "UNREAD").length} okunmamış)</summary><MachineAlertControls />{alertWarning && <p role="status" className="text-sm text-red-700">{alertWarning}</p>}{!notifications.length && <p className="py-3 text-sm">Aktif makine bildirimi yok.</p>}{notifications.map(n => <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3 text-sm"><div><Link className="font-semibold underline" href={`?id=${encodeURIComponent(n.entityId!)}#machine-detail`}>{n.title}</Link><p>{n.message}</p></div>{n.status === "UNREAD" ? <MachineAlertControls id={n.id} /> : <span className="text-muted-foreground">Okundu</span>}</div>)}</details>
      {context.access.manage && ["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(context.user.role) && <details><summary className="cursor-pointer py-2 font-semibold">Makine Bildirim Eşikleri</summary><MachineAlertSettings key={alertConfig.version} config={alertConfig} /></details>}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">{cards.map(([label, value, query]) => <Link href={`/warehouse/machines?${query}${params.hotel ? `&hotel=${encodeURIComponent(params.hotel)}` : ""}${params.city ? `&city=${encodeURIComponent(params.city)}` : ""}`} key={label} className="rounded-md border bg-white p-3"><span className="text-xs text-muted-foreground">{label}</span><strong className="mt-2 block text-xl">{value}</strong></Link>)}</div>
      <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm">Kod, ad, marka / model<input name="q" defaultValue={params.q} className="h-10 min-w-0 rounded-md border px-2" /></label>
        <label className="grid gap-1 text-sm">Otel<select name="hotel" defaultValue={params.hotel} className="h-10 min-w-0 rounded-md border"><option value="">Tüm oteller</option>{options.hotels.map(h => <option key={h.id} value={h.id}>{h.branchName}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Şehir<select name="city" defaultValue={params.city} className="h-10 rounded-md border"><option value="">Tüm şehirler</option>{[...new Set(options.hotels.map(h => h.city))].sort().map(city => <option key={city}>{city}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Teknik durum<select name="technicalStatus" defaultValue={params.technicalStatus} className="h-10 rounded-md border"><option value="">Tüm durumlar</option>{Object.entries(technicalLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Durum grubu<select name="technicalGroup" defaultValue={params.technicalGroup ?? ""} className="h-10 rounded-md border"><option value="">Tüm gruplar</option><option value="attention">Arızalı / tamirde</option><option value="unavailable">Devre dışı / emekli</option></select></label>
        <label className="grid gap-1 text-sm">Fiziksel konum<select name="locationType" defaultValue={params.locationType} className="h-10 rounded-md border"><option value="">Tüm konumlar</option>{Object.entries(locationLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <button className="self-end rounded-md bg-[#17201b] px-4 py-2 text-white">Filtrele</button><Link className="self-end p-2 underline" href="/warehouse/machines">Temizle</Link>
        <a className="self-end p-2 underline" href={`/warehouse/machines/export?${reportParams}`}>CSV Raporunu İndir</a>
        {!context.access.scoped && <a className="self-end p-2 underline" href={`/warehouse/machines/export?${reportParams}&history=transfers`}>Transfer Geçmişini İndir</a>}
      </form>
      <div className="overflow-x-auto max-md:hidden"><table className="w-full text-left text-sm"><thead><tr>{["Makine Kodu", "Marka / Model", "Mevcut Konum", "Otel Adı", "Teknik Durum", "Son Hareket", "Arıza Sayısı", "Son Arıza", "İşlemler"].map(h => <th key={h} className="border-b p-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map(machine => <tr key={machine.id}><td className="border-b p-2"><Link className="font-semibold underline" href={`?id=${machine.id}`}>{machine.assetCode}</Link><p>{machine.name}</p></td><td className="border-b p-2">{machine.brand} / {machine.model}</td><td className="border-b p-2">{locationLabels[machine.currentLocationType]}<p>{machine.currentLocationLabel}</p></td><td className="border-b p-2">{machine.currentLocationType === "HOTEL" ? machine.currentLocationLabel : "-"}</td><td className="border-b p-2">{technicalLabels[machine.technicalStatus]}</td><td className="border-b p-2">{when(machine.activities[0]?.createdAt ?? machine.createdAt)}</td><td className="border-b p-2">{machine.faults.length}</td><td className="border-b p-2">{when(machine.faults[0]?.reportedAt ?? null)}</td><td className="border-b p-2"><Link className="underline" href={`?id=${machine.id}#machine-detail`}>{context.access.manage ? "Detay / Transfer / Durum" : "Detay Gör"}</Link><Link className="mt-2 block underline" href={`?id=${machine.id}#machine-service`}>{context.access.manage ? "Arıza / Bakım" : "Arıza Geçmişi"}</Link></td></tr>)}</tbody></table></div>
      <div className="grid gap-2 md:hidden">{rows.map(machine => <article className="rounded-md border bg-white p-3" key={machine.id}><Link className="font-semibold underline" href={`?id=${machine.id}#machine-detail`}>{machine.assetCode} · {machine.name}</Link><p>{machine.brand} / {machine.model}</p><p>{technicalLabels[machine.technicalStatus]} · {locationLabels[machine.currentLocationType]}</p><p>{machine.currentLocationLabel}</p><p>Arıza: {machine.faults.length} · Son: {when(machine.faults[0]?.reportedAt ?? null)}</p><Link className="mt-2 block underline" href={`?id=${machine.id}#machine-service`}>Arıza / Bakım Geçmişi</Link></article>)}</div>
      {!rows.length && <p className="py-8 text-center">Filtrelere uygun makine kaydı bulunamadı.</p>}
      <MachineCostReport machines={costMachines} selectedYear={params.costYear} query={{ ...Object.fromEntries(reportParams), ...(detail ? { id: detail.id } : {}) }} />
      {context.access.manage && <details><summary className="cursor-pointer py-3 font-semibold">Yeni Makine / Toplu İçe Aktar</summary><MachineCreateForm options={options} /></details>}
      {context.access.manage && ["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(context.user.role) && <details><summary className="cursor-pointer py-3 font-semibold">Arıza / Bakım Kategorileri</summary>{categories.map(category => <MachineCategoryForm key={`${category.id}-${category.version}`} category={category} />)}<h3 className="pt-3 font-semibold">Yeni Kategori</h3><MachineCategoryForm /></details>}
      {detail && <section id="machine-detail" className="space-y-4 border-t py-5">
        <h2 className="text-xl font-semibold">{detail.assetCode} · {detail.name}</h2><p>{detail.brand} / {detail.model} · Seri: {detail.serialNumber ?? "Yok"}</p>
        <p>{technicalLabels[detail.technicalStatus]} · {locationLabels[detail.currentLocationType]} · {detail.currentLocationLabel}</p>
        <p>Kayıt: {when(detail.createdAt)} · Satın alma: {when(detail.purchaseDate)} · Garanti bitişi: {when(detail.warrantyUntil)}</p>
        <p>{detail.specifications}</p><p>{detail.notes}</p>
        {!context.access.scoped && <MachineFiles machineId={detail.id} manage={context.access.manage && detail.technicalStatus !== "RETIRED"} files={visibleFiles.filter(file => !file.faultId).map(({ id, originalName, mimeType, size }) => ({ id, originalName, mimeType, size }))} />}
        {context.access.manage && detail.technicalStatus !== "RETIRED" && <MachineCommandForm key={`${detail.id}-${detail.version}`} options={options} machine={{ ...detail, openTransfer: detail.transfers.some(t => t.status === "IN_TRANSIT") }} />}
        <section id="machine-service" className="space-y-3 border-t py-4">
          <h3 className="font-semibold">Arıza ve Bakım Kayıtları</h3>
          {stats && <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">{[["Toplam Arıza", stats.total], ["Son 12 Ay Arıza", stats.lastYear], ["Bakım Sayısı", stats.maintenance], ["Açık Kayıt", stats.active], ["Kayıtlı Çalışma Dışı Süre", `${stats.downtimeHours.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} saat`], ["Son Bakım / Onarım", when(stats.lastRepair)]].map(([label, value]) => <div key={label} className="border-b py-2"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>}
          {!!stats?.repeatCategories.length && <div className="border-l-4 border-amber-500 px-3 text-sm"><h4 className="font-semibold">Tekrarlayan Arızalar</h4>{stats.repeatCategories.map(([id, count]) => <p key={id}>{detail.faults.find(f => f.categoryId === id)?.categoryName}: {count} kayıt</p>)}</div>}
          {context.access.manage && detail.technicalStatus !== "RETIRED" && <details><summary className="cursor-pointer py-2 font-semibold">Arıza Bildir / Bakım Ekle</summary><MachineServiceForm key={`new-${detail.id}-${detail.version}`} machineId={detail.id} machineVersion={detail.version} categories={categories} /></details>}
          {!detail.faults.length && <p className="text-sm text-muted-foreground">Arıza / bakım kaydı bulunamadı.</p>}
          {detail.faults.map(f => <article key={f.id} className="space-y-2 border-b py-4 text-sm">
            <h4 className="font-semibold">{serviceKindLabels[f.kind]} · {f.categoryName} · {faultStatusLabels[f.status]}</h4>
            <p>{severityLabels[f.severity]} · {when(f.reportedAt)} · {(f.locationAtFault as { label?: string }).label}</p><p className="whitespace-pre-wrap break-words">{f.description}</p>
            <p>Bildiren: {actorNames.get(f.createdById) ?? "Kullanıcı"} · Makine çalışamıyor: {f.stopsOperation ? "Evet" : "Hayır"}</p>
            <p>Tamir başlangıcı: {when(f.repairStartedAt)} · Onarım: {when(f.repairedAt)} · Kapanış: {when(f.closedAt)}</p>
            {f.outcome && <p className="font-semibold">Sonuç: {outcomeLabels[f.outcome]}</p>}
            {f.serviceProvider && <p>Kişi / servis: {f.serviceProvider}</p>}
            {f.workPerformed && <p className="whitespace-pre-wrap break-words">Yapılan işlem: {f.workPerformed}</p>}
            {f.replacedParts && <p className="whitespace-pre-wrap break-words">Değişen parçalar: {f.replacedParts}</p>}
            {f.repairNotes && <p className="whitespace-pre-wrap break-words">Servis açıklaması: {f.repairNotes}</p>}
            {f.repairCost !== null && <p>Maliyet: {Number(f.repairCost).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {f.currency}</p>}
            {f.closedById && <p>Kapatan: {actorNames.get(f.closedById) ?? "Kullanıcı"}</p>}
            <MachineFiles machineId={detail.id} faultId={f.id} manage={context.access.manage && detail.technicalStatus !== "RETIRED"} files={visibleFiles.filter(file => file.faultId === f.id).map(({ id, originalName, mimeType, size }) => ({ id, originalName, mimeType, size }))} />
            {context.access.manage && f.status !== "CLOSED" && detail.technicalStatus !== "RETIRED" && <details><summary className="cursor-pointer py-2 font-semibold">Aşamayı Güncelle / Sonuçlandır</summary><MachineServiceForm key={`${f.id}-${f.version}-${detail.version}`} machineId={detail.id} machineVersion={detail.version} categories={categories} record={{ ...f, repairCost: f.repairCost?.toString() ?? null }} /></details>}
          </article>)}
        </section>
        <h3 className="font-semibold">Konum Geçmişi</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Başlangıç", "Bitiş", "Konum"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{detail.placements.map(p => <tr key={p.id}><td className="border-t p-2">{when(p.startedAt)}</td><td className="border-t p-2">{p.endedAt ? when(p.endedAt) : "Devam ediyor"}</td><td className="border-t p-2">{locationLabels[p.locationType]} · {p.locationLabel}</td></tr>)}</tbody></table></div>
        <h3 className="font-semibold">Transfer Geçmişi</h3>{detail.transfers.map(t => <div key={t.id} className="border-b py-2 text-sm"><strong>{transferLabels[t.status]}</strong><p>{(t.fromLocation as { label?: string })?.label} → {(t.toLocation as { label?: string })?.label}</p><p>{transferReasons[t.reason as keyof typeof transferReasons]} · {when(t.dispatchedAt)} · Teslim: {when(t.receivedAt)}</p><p>{t.notes} {t.cancellationReason}</p></div>)}
        <h3 className="font-semibold">İşlem Günlüğü</h3>{detail.activities.map(a => <p className="border-b py-2 text-sm" key={a.id}>{when(a.createdAt)} · {a.reason} · Kullanıcı: {actorNames.get(a.actorId) ?? a.actorId}</p>)}
      </section>}
    </div>
  </AppShell>;
}
