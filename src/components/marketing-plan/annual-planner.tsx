"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Pencil, Plus, X } from "lucide-react";
import { saveMarketingEntry } from "@/app/marketing-plan/actions";
import { marketingMonths, marketingPriorities, type MarketingEntryInput, type MarketingEntryView } from "@/lib/marketing-plan/domain";

const control = "h-10 w-full min-w-0 rounded-md border bg-white px-3 text-sm";
const priorityColor: Record<string, string> = { CRITICAL: "bg-rose-50 text-rose-800", HIGH: "bg-amber-50 text-amber-900", MEDIUM: "bg-sky-50 text-sky-800", LOW: "bg-emerald-50 text-emerald-800" };
const day = (date: string, short = false) => new Intl.DateTimeFormat("tr-TR", { weekday: short ? "short" : "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const agendaColumns = ["w-28 lg:w-[8%]", "w-24 lg:w-[8%]", "w-56 lg:w-[14%]", "w-40 lg:w-[9%]", "w-40 lg:w-[11%]", "w-56 lg:w-[17%]", "w-64 lg:w-[18%]", "w-28 lg:w-[9%]", "w-16 lg:w-[6%]"];
const monthlyColumns = ["w-28 lg:w-[10%]", "w-36 lg:w-[14%]", "lg:w-[24%]", "lg:w-[24%]", "lg:w-[22%]", "w-16 lg:w-[6%]"];
const compactTable = "w-full table-fixed text-left text-sm lg:min-w-0 lg:text-xs lg:[&_th]:p-1.5 lg:[&_td]:p-1.5 lg:[&_th]:break-words lg:[&_td]:[overflow-wrap:anywhere]";

function AgendaText({ children }: { children: string }) {
  if (!children) return null;
  return <><span className="lg:hidden">{children}</span><details className="group hidden lg:block"><summary title={children} className="line-clamp-2 cursor-pointer list-none whitespace-pre-wrap rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 group-open:line-clamp-none">{children}</summary></details></>;
}

export function AnnualPlanner({ entries, year, editable }: { entries: MarketingEntryView[]; year: number; editable: boolean }) {
  const [editing, setEditing] = useState<MarketingEntryInput | null>(null);
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const router = useRouter();
  const visible = entries.filter(entry => (!month || entry.month === Number(month)) && (!search || [entry.title, entry.category, entry.featuredProduct, entry.campaignIdea, entry.notes, entry.season].join(" ").toLocaleLowerCase("tr-TR").includes(search.toLocaleLowerCase("tr-TR"))));
  const create = (kind: "EVENT" | "MONTHLY") => setEditing({ year, month: Number(month) || 1, kind, date: kind === "EVENT" ? `${year}-${(month || "1").padStart(2, "0")}-01` : "", title: "", category: "", featuredProduct: "", campaignIdea: "", notes: "", priority: "MEDIUM", season: "" });
  const editButton = (entry: MarketingEntryView) => editable ? <button type="button" title="Düzenle" aria-label={`${entry.title} düzenle`} onClick={() => setEditing(entry)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border hover:bg-gray-100 lg:size-6"><Pencil className="size-4 lg:size-3.5" /></button> : null;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-semibold">Yıl<select className={`${control} w-28`} value={year} onChange={e => router.push(`/marketing-plan?year=${e.target.value}`)}>{[...new Set([2027, year - 1, year, year + 1])].filter(y => y >= 2020 && y <= 2100).sort().map(y => <option key={y}>{y}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-semibold">Ay<select className={`${control} w-40`} value={month} onChange={e => setMonth(e.target.value)}><option value="">Tüm yıl</option>{marketingMonths.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
      <label className="grid min-w-48 flex-1 gap-1 text-sm font-semibold">Ara<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Etkinlik, ürün veya kampanya" className={control} /></label>
      {editable && <button type="button" onClick={() => create("EVENT")} className="inline-flex h-10 items-center gap-2 rounded-md bg-[#17201b] px-4 text-sm font-semibold text-white"><Plus className="size-4" />Yeni Etkinlik</button>}
    </div>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{year} Yıllık Ajanda <span className="text-sm font-normal text-muted-foreground">({visible.filter(e => e.kind === "EVENT").length} etkinlik)</span></h2>
      <div className="overflow-x-auto rounded-md border"><table className={`min-w-[1100px] ${compactTable}`}>
        <thead className="bg-[#203864] text-white"><tr>{["Tarih", "Gün", "Gün / Etkinlik", "Kategori", "Öne Çıkan Ürün", "Kampanya / İletişim Fikri", "Uygulama Notu", "Öncelik", ...(editable ? ["İşlem"] : [])].map((h, i) => <th key={h} className={`p-3 align-top ${agendaColumns[i]}`}>{h}</th>)}</tr></thead>
        {marketingMonths.map((label, index) => { const events = visible.filter(e => e.kind === "EVENT" && e.month === index + 1); if (month && Number(month) !== index + 1) return null; return <tbody key={label}>
          <tr className="bg-[#edf2f7]"><th colSpan={editable ? 9 : 8} className="border-t px-3 py-2 font-semibold">{label}</th></tr>
          {events.map(entry => <tr key={entry.id} className="border-t align-top odd:bg-white even:bg-gray-50/50">
            <td className="p-3 tabular-nums"><span className="lg:hidden">{entry.date.split("-").reverse().join(".")}</span><time dateTime={entry.date} className="hidden lg:block">{entry.date.slice(5).split("-").reverse().join(".")}<span className="block text-muted-foreground">{entry.year}</span></time></td><td className="p-3"><span className="lg:hidden">{day(entry.date)}</span><span className="hidden lg:inline" title={day(entry.date)}>{day(entry.date, true)}</span></td><td className="break-words p-3 font-semibold"><AgendaText>{entry.title}</AgendaText></td><td className="break-words p-3"><AgendaText>{entry.category}</AgendaText></td><td className="break-words p-3"><AgendaText>{entry.featuredProduct}</AgendaText></td><td className="whitespace-pre-wrap break-words p-3"><AgendaText>{entry.campaignIdea}</AgendaText></td><td className="whitespace-pre-wrap break-words p-3"><AgendaText>{entry.notes}</AgendaText></td><td className="p-3"><span className={`inline-block rounded px-2 py-1 text-xs font-semibold lg:px-1 lg:py-0.5 ${priorityColor[entry.priority]}`}>{marketingPriorities[entry.priority]}</span></td>{editable && <td className="p-3">{editButton(entry)}</td>}
          </tr>)}
          {!events.length && <tr><td colSpan={editable ? 9 : 8} className="p-3 text-muted-foreground">{search ? "Aramaya uygun etkinlik yok." : "Etkinlik bulunmuyor."}</td></tr>}
        </tbody>; })}
      </table></div>
    </section>
    <section className="space-y-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Aylık Kampanya Planı</h2>{editable && <button type="button" onClick={() => create("MONTHLY")} className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-semibold"><Plus className="size-4" />Yeni Kampanya Kalemi</button>}</div>
      <div className="overflow-x-auto rounded-md border"><table className={`min-w-[850px] ${compactTable}`}><thead className="bg-[#203864] text-white"><tr>{["Ay", "Sezon", "Ana Ürün Odağı", "Ana Kampanya Önerisi", "Operasyon / Pazarlama Aksiyonu", ...(editable ? ["İşlem"] : [])].map((h, i) => <th key={h} className={`p-3 ${monthlyColumns[i]}`}>{h}</th>)}</tr></thead><tbody>
        {visible.filter(e => e.kind === "MONTHLY").map(entry => <tr key={entry.id} className="border-t align-top even:bg-gray-50"><td className="p-3 font-semibold">{marketingMonths[entry.month - 1]}{entry.title !== marketingMonths[entry.month - 1] && <p className="mt-1 font-normal"><AgendaText>{entry.title}</AgendaText></p>}</td><td className="break-words p-3"><AgendaText>{entry.season}</AgendaText></td><td className="whitespace-pre-wrap break-words p-3"><AgendaText>{entry.featuredProduct}</AgendaText></td><td className="whitespace-pre-wrap break-words p-3"><AgendaText>{entry.campaignIdea}</AgendaText></td><td className="whitespace-pre-wrap break-words p-3"><AgendaText>{entry.notes}</AgendaText></td>{editable && <td className="p-3">{editButton(entry)}</td>}</tr>)}
        {!visible.some(e => e.kind === "MONTHLY") && <tr><td colSpan={editable ? 6 : 5} className="p-3 text-muted-foreground">Kampanya planı bulunamadı.</td></tr>}
      </tbody></table></div>
    </section>
    {editing && <EntryEditor entry={editing} onClose={() => setEditing(null)} />}
  </div>;
}

function EntryEditor({ entry, onClose }: { entry: MarketingEntryInput; onClose(): void }) {
  const [value, setValue] = useState(entry);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector<HTMLElement>("button")?.focus();
    return () => { document.body.style.overflow = previous; previousFocus?.focus(); };
  }, []);
  const close = () => { if (!pending && (JSON.stringify(value) === JSON.stringify(entry) || window.confirm("Kaydedilmemiş değişikliklerden vazgeçilsin mi?"))) onClose(); };
  const field = (name: "title" | "category" | "featuredProduct" | "campaignIdea" | "notes" | "season", label: string, multiline = false) => <label className={`grid gap-1 text-sm font-semibold ${multiline ? "sm:col-span-2" : ""}`}>{label}{multiline ? <textarea maxLength={4000} value={value[name]} onChange={e => setValue(old => ({ ...old, [name]: e.target.value }))} className="min-h-24 w-full rounded-md border p-3 text-sm font-normal" /> : <input required={name === "title"} maxLength={name === "title" ? 500 : 4000} value={value[name]} onChange={e => setValue(old => ({ ...old, [name]: e.target.value }))} className={`${control} font-normal`} />}</label>;
  return createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3" onKeyDown={e => {
    if (e.key === "Escape") close();
    if (e.key === "Tab") {
      const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') ?? []).filter(el => !el.closest("fieldset:disabled"));
      const first = elements[0], last = elements[elements.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  }}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="marketing-editor-title" className="max-h-[95dvh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
      <div className="mb-5 flex items-center justify-between gap-3"><h2 id="marketing-editor-title" className="text-lg font-semibold">{entry.id ? "Plan Kalemini Düzenle" : entry.kind === "EVENT" ? "Yeni Etkinlik" : "Yeni Kampanya Kalemi"}</h2><button type="button" aria-label="Kapat" title="Kapat" disabled={pending} onClick={close} className="inline-flex size-9 items-center justify-center rounded-md border"><X className="size-4" /></button></div>
      <form onSubmit={e => { e.preventDefault(); setMessage(""); startTransition(async () => { try { const result = await saveMarketingEntry(value); if (result.success) { router.refresh(); onClose(); } else setMessage(result.message); } catch { setMessage("Kayıt tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin."); } }); }}>
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2 disabled:opacity-60">
          <label className="grid gap-1 text-sm font-semibold">Ay<select value={value.month} onChange={e => { const month = Number(e.target.value); setValue(old => ({ ...old, month, ...(old.kind === "EVENT" ? { date: `${old.year}-${String(month).padStart(2, "0")}-01` } : {}) })); }} className={control}>{marketingMonths.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
          {value.kind === "EVENT" ? <label className="grid gap-1 text-sm font-semibold">Tarih<input required type="date" min={`${value.year}-01-01`} max={`${value.year}-12-31`} value={value.date} onChange={e => setValue(old => ({ ...old, date: e.target.value, month: Number(e.target.value.slice(5, 7)) || old.month }))} className={control} /></label> : field("season", "Sezon")}
          {field("title", value.kind === "EVENT" ? "Gün / Etkinlik" : "Plan Başlığı")}
          {value.kind === "EVENT" && field("category", "Kategori")}
          {field("featuredProduct", value.kind === "EVENT" ? "Öne Çıkan Ürün" : "Ana Ürün Odağı")}
          {value.kind === "EVENT" && <label className="grid gap-1 text-sm font-semibold">Öncelik<select value={value.priority} onChange={e => setValue(old => ({ ...old, priority: e.target.value as MarketingEntryInput["priority"] }))} className={control}>{Object.entries(marketingPriorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
          {field("campaignIdea", value.kind === "EVENT" ? "Kampanya / İletişim Fikri" : "Ana Kampanya Önerisi", true)}
          {field("notes", value.kind === "EVENT" ? "Uygulama Notu" : "Operasyon / Pazarlama Aksiyonu", true)}
        </fieldset>
        {message && <p role="alert" className="mt-4 text-sm text-red-700">{message}</p>}
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={pending} onClick={close} className="rounded-md border px-4 py-2 text-sm">İptal</button><button disabled={pending} className="rounded-md bg-[#17201b] px-4 py-2 text-sm font-semibold text-white">{pending ? "Kaydediliyor…" : "Kaydet"}</button></div>
      </form>
    </section>
  </div>, document.body);
}
