"use client";

import type React from "react";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Filter, Plus, Search, Star, X } from "lucide-react";

import { createCandidate } from "@/app/candidates/actions";
import { CandidateForm } from "@/components/candidates/candidate-form";
import { LeadDetail } from "@/components/leads/lead-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/candidates";
import { leadCategoryLabel, leadStatusLabel, type LeadView } from "@/lib/leads";
import { relativeTime } from "@/lib/qualification";
import type { Candidate } from "@/types/candidate";
import { candidateMatchesScoreRange, candidateScoreDistribution, type CandidateScoreDistribution } from "@/lib/candidate-score-distribution";

const ALL = "Tümü";

type CandidateListProps = {
  candidates: Candidate[];
  leads?: LeadView[];
  conceptOptions?: string[];
  tagOptions?: string[];
  availableLocations?: { id: string; name: string; city: string; district: string | null }[];
  initialQuery?: string;
  initialTags?: string[];
  initialCity?: string;
  initialScoreRange?: string;
  initialTemperature?: string;
  initialConcepts?: string[];
  filterOptions?: { city: string; status: string; temperature: string }[];
  serverSearch?: boolean;
  totalScoreDistribution?: CandidateScoreDistribution;
  initialLeadId?: string;
  initialStatus?: string;
  initialFollowUp?: string;
  referenceNow?: number;
  view?: "active" | "passive";
  activeCount?: number;
  passiveCount?: number;
};

type UnifiedRow =
  | { type: "candidate"; id: string; date: string; candidate: Candidate; lead?: never }
  | { type: "lead"; id: string; date: string; lead: LeadView; candidate?: never };

export function CandidateList({
  candidates,
  leads = [],
  conceptOptions = [],
  tagOptions = [],
  availableLocations = [],
  initialQuery = "",
  initialTags = [],
  initialCity = ALL,
  initialScoreRange = "",
  initialTemperature = ALL,
  initialConcepts = [],
  filterOptions,
  serverSearch = false,
  totalScoreDistribution,
  initialLeadId,
  initialStatus,
  initialFollowUp,
  referenceNow,
  view = "active",
  activeCount = candidates.length,
  passiveCount = 0,
}: CandidateListProps) {
  const router = useRouter();
  const [refreshPending, startRefresh] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [selectedTags, setSelectedTags] = useState<string[]>(initialTags);
  const tagKey = JSON.stringify(selectedTags);
  const initialTagKey = JSON.stringify(initialTags);
  const [city, setCity] = useState(initialCity);
  const [status, setStatus] = useState(initialStatus || ALL);
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>(initialConcepts);
  const [temperature, setTemperature] = useState(initialTemperature);
  const [scoreRange, setScoreRange] = useState(initialScoreRange);
  const filterKey = JSON.stringify({ city, status, temperature, concepts: selectedConcepts, score: scoreRange });
  const initialFilterKey = JSON.stringify({ city: initialCity, status: initialStatus || ALL, temperature: initialTemperature, concepts: initialConcepts, score: initialScoreRange });
  useEffect(() => {
    if (!serverSearch || (query.trim() === initialQuery.trim() && tagKey === initialTagKey && filterKey === initialFilterKey)) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (query.trim()) params.set("q", query.trim());
      else params.delete("q");
      params.delete("tag");
      for (const tag of JSON.parse(tagKey) as string[]) params.append("tag", tag);
      const filters = JSON.parse(filterKey) as { city: string; status: string; temperature: string; concepts: string[]; score: string };
      if (filters.score) params.set("score", filters.score);
      else params.delete("score");
      for (const field of ["city", "status", "temperature"] as const) {
        if (filters[field] !== ALL) params.set(field, filters[field]);
        else params.delete(field);
      }
      params.delete("concept");
      for (const concept of filters.concepts) params.append("concept", concept);
      startRefresh(() => router.replace(`${window.location.pathname}${params.size ? `?${params}` : ""}`, { scroll: false }));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, initialQuery, serverSearch, router, tagKey, initialTagKey, filterKey, initialFilterKey]);
  const [followUp, setFollowUp] = useState(initialFollowUp || ALL);
  const [sort, setSort] = useState("Puan öncelikli");
  const [open, setOpen] = useState(false);
  const effectiveReferenceNow = referenceNow ?? 0;

  const rows = useMemo<UnifiedRow[]>(() => {
    const candidateRows = candidates.map((candidate) => ({
      type: "candidate" as const,
      id: `candidate:${candidate.id}`,
      date: candidate.updatedAt || candidate.createdAt,
      candidate,
    }));
    const leadRows = leads.map((lead) => ({
      type: "lead" as const,
      id: `lead:${lead.id}`,
      date: lead.leadDate,
      lead,
    }));

    return [...leadRows, ...candidateRows];
  }, [candidates, leads]);
  const [selectedLead, setSelectedLead] = useState<LeadView | null>(() => {
    if (!initialLeadId) return null;
    const lead = leads.find((item) => item.id === initialLeadId);

    return lead ?? null;
  });

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !open && !selectedLead && !refreshPending) {
        startRefresh(() => router.refresh());
      }
    };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, selectedLead, refreshPending, router]);

  const values = (items: string[]) => Array.from(new Set(items.filter(Boolean))).sort((a, b) => a.localeCompare(b, "tr"));
  const cityOptions = values([...(filterOptions ?? candidates).map((candidate) => candidate.city), ...leads.map((lead) => lead.city)]);
  const statusOptions = values([
    ...(filterOptions ?? candidates).map((candidate) => candidate.status),
    ...leads.flatMap((lead) => [lead.processStatus || lead.status, lead.status]),
  ]);
  const temperatureOptions = values((filterOptions ?? candidates).map((candidate) => candidate.temperature));
  const conceptFilterOptions = values([
    ...conceptOptions,
    ...candidates.flatMap((candidate) => candidate.concepts.map((item) => item.name)),
    ...candidates.map((candidate) => candidate.interestedConcept),
    ...leads.flatMap((lead) => lead.concepts.map((item) => item.name)),
    ...leads.map((lead) => lead.requestedConcept),
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    const filteredRows = rows.filter((row) => {
      const item = row.type === "candidate" ? row.candidate : row.lead;
      const task = row.type === "candidate" ? nextOpenTask(row.candidate) : nextLeadTask(row.lead);
      const concepts = row.type === "candidate" ? row.candidate.concepts.map((concept) => concept.name) : row.lead.concepts.map((concept) => concept.name);
      const primaryConcept = row.type === "candidate" ? row.candidate.interestedConcept : row.lead.requestedConcept;
      const rowStatus = row.type === "candidate" ? row.candidate.status : row.lead.processStatus || row.lead.status;
      const rowTemperature = row.type === "candidate" ? row.candidate.temperature : "";
      const rowTags = row.type === "candidate" ? row.candidate.tags.map((tag) => tag.name) : [];
      const nextFollowUpAt = row.type === "candidate" ? row.candidate.nextFollowUpAt : row.lead.nextFollowUpAt;
      const text = [
        item.fullName,
        item.phone,
        item.email,
        item.city,
        row.type === "candidate" ? row.candidate.district : "",
        row.type === "candidate" ? row.candidate.investmentBudget : row.lead.investmentBudget,
        primaryConcept,
        row.type === "candidate" ? row.candidate.generalNotes : row.lead.description,
        ...concepts,
        ...rowTags,
        ...(row.type === "candidate"
          ? row.candidate.interactions.flatMap((interaction) => [interaction.title, interaction.description, interaction.nextAction])
          : row.lead.activities.map((activity) => activity.description)),
        task?.title,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr");

      return (
        (serverSearch || !q || text.includes(q)) &&
        (serverSearch || city === ALL || item.city === city) &&
        (serverSearch || status === ALL || rowStatus === status) &&
        (followUp !== "overdue" || (!!nextFollowUpAt && new Date(nextFollowUpAt).getTime() < effectiveReferenceNow)) &&
        (serverSearch || !selectedConcepts.length || selectedConcepts.some((concept) => concepts.includes(concept) || primaryConcept === concept)) &&
        (serverSearch || !selectedTags.length || selectedTags.some((tag) => rowTags.includes(tag))) &&
        (serverSearch || candidateMatchesScoreRange(row.type === "candidate" ? row.candidate.qualificationScore : null, scoreRange)) &&
        (serverSearch || temperature === ALL || rowTemperature === temperature)
      );
    });

    return filteredRows.sort((a, b) => {
      if (sort === "Puan öncelikli") return rowScore(b) - rowScore(a) || contactDateValue(b) - contactDateValue(a) || dateValue(b.date) - dateValue(a.date);
      if (sort === "Görüşme yeni") return contactDateValue(b) - contactDateValue(a) || rowScore(b) - rowScore(a);
      if (sort === "Takip yakın") return dateValue(rowFollowUp(a)) - dateValue(rowFollowUp(b));
      return dateValue(b.date) - dateValue(a.date);
    });
  }, [city, effectiveReferenceNow, followUp, query, rows, selectedConcepts, selectedTags, sort, status, temperature, serverSearch, scoreRange]);

  const scoreDistribution = totalScoreDistribution ?? candidateScoreDistribution(filtered.flatMap(row => row.type === "candidate" ? [row.candidate] : []));

  const reset = () => {
    setQuery("");
    setCity(ALL);
    setStatus(ALL);
    setFollowUp(ALL);
    setSelectedConcepts([]);
    setSelectedTags([]);
    setTemperature(ALL);
    setScoreRange("");
    setSort("Puan öncelikli");
  };

  return (
    <div className="space-y-4">
      <Card className="rounded-lg border-[#dfe4dc] bg-white shadow-none">
        <CardHeader>
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <CardTitle>{view === "passive" ? "Pasif Franchise Adayları" : "Franchise Adayları"}</CardTitle>
              <p className="mt-1 text-sm text-[#65705f]">
                {filtered.length} kayıt gösteriliyor. {view === "passive" ? `${passiveCount} pasif aday arşivde tutuluyor.` : `${activeCount} aktif franchise adayı yönetiliyor.`}
                {serverSearch && !initialQuery && !initialTags.length && !initialScoreRange && initialCity === ALL && (!initialStatus || initialStatus === ALL) && initialTemperature === ALL && !initialConcepts.length && candidates.length < (view === "passive" ? passiveCount : activeCount) ? " İlk 250 kayıt puan önceliğiyle gösteriliyor; arama ve filtreler tüm adayları kapsar." : ""}
                {serverSearch && refreshPending ? " Aranıyor…" : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" variant={view === "active" ? "default" : "outline"} className={view === "active" ? "bg-[#17201b] text-white" : ""}>
                  <Link href="/candidates">Aktif Adaylar ({activeCount})</Link>
                </Button>
                <Button asChild size="sm" variant={view === "passive" ? "default" : "outline"} className={view === "passive" ? "bg-[#17201b] text-white" : ""}>
                  <Link href="/candidates?view=passive">Pasif Adaylar ({passiveCount})</Link>
                </Button>
              </div>
            </div>
            {view === "active" ? (
              <Button onClick={() => setOpen(true)} className="bg-[#17201b] text-white">
                <Plus className="size-4" />
                Yeni Aday Ekle
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 xl:grid-cols-[1.6fr_0.8fr_0.8fr_0.8fr_auto]">
            <label className="flex h-11 items-center gap-2 rounded-lg border border-[#d3d9cf] bg-[#f8faf6] px-3">
              <Search className="size-4" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="İsim, not, etiket, konsept veya telefon ara" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            </label>
            <Select value={city} set={setCity} items={cityOptions} label="Şehir" />
            <Select value={status} set={setStatus} items={statusOptions} label="Durum" />
            <Select value={sort} set={setSort} items={["Puan öncelikli", "Görüşme yeni", "Takip yakın"]} label="Sıralama" includeAll={false} />
            <Button variant="outline" onClick={reset}>
              <Filter className="size-4" />
              Sıfırla
            </Button>
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr_0.8fr]">
            <MultiFilter
              title="Konsept filtresi"
              items={conceptFilterOptions}
              selected={selectedConcepts}
              setSelected={setSelectedConcepts}
              footer={<CandidateScoreDistributionBox distribution={scoreDistribution} selected={scoreRange} onSelect={(range) => setScoreRange((current) => current === range ? "" : range)} />}
            />
            <MultiFilter title="Etiket filtresi" items={values([...tagOptions, ...candidates.flatMap((candidate) => candidate.tags.map((tag) => tag.name))])} selected={selectedTags} setSelected={setSelectedTags} />
            <Select value={temperature} set={setTemperature} items={temperatureOptions} label="Sıcaklık" />
          </div>
          <div className="overflow-x-auto rounded-lg border border-[#dfe4dc]">
            <table className="w-full min-w-[1260px] text-left text-sm">
              <thead className="bg-[#f6f7f4] text-xs uppercase text-[#65705f]">
                <tr>
                  {["Kayıt", "Telefon", "Şehir", "Bütçe", "Konseptler", "Puan", "Durum", "Son Temas", "Sıradaki Aksiyon"].map((header) => (
                    <th key={header} className="px-4 py-3">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0e9]">
                {filtered.map((row) => (
                  <UnifiedTableRow key={row.id} row={row} onOpenLead={(lead) => setSelectedLead(lead)} />
                ))}
              </tbody>
            </table>
            {filtered.length === 0 ? <p className="p-8 text-center text-sm text-[#65705f]">Filtrelere uygun aday veya lead bulunamadı.</p> : null}
          </div>
        </CardContent>
      </Card>

      {open ? (
        <Modal title="Yeni Aday Ekle" description="Franchise adayını kalıcı olarak kaydet." onClose={() => setOpen(false)}>
          <CandidateForm action={createCandidate} conceptOptions={conceptFilterOptions} tagOptions={tagOptions} onCancel={() => setOpen(false)} onSuccess={() => setOpen(false)} />
        </Modal>
      ) : null}

      {selectedLead ? (
        <Modal title={`${selectedLead.fullName} - Lead Detayı`} description="Lead detayını aynı aday çalışma ekranında yönet." onClose={() => setSelectedLead(null)}>
          <LeadDetail lead={selectedLead} availableLocations={availableLocations} />
        </Modal>
      ) : null}
    </div>
  );
}

function UnifiedTableRow({ row, onOpenLead }: { row: UnifiedRow; onOpenLead: (lead: LeadView) => void }) {
  const isLead = row.type === "lead";
  const item = isLead ? row.lead : row.candidate;
  const task = isLead ? nextLeadTask(row.lead) : nextOpenTask(row.candidate);
  const latestContact = isLead ? latestLeadContactText(row.lead) : latestCandidateContactText(row.candidate);
  const concepts = isLead
    ? row.lead.concepts.length ? row.lead.concepts : [{ id: row.lead.requestedConcept, name: row.lead.requestedConcept, code: row.lead.requestedConcept }]
    : row.candidate.concepts.length ? row.candidate.concepts : [{ id: row.candidate.interestedConcept, name: row.candidate.interestedConcept, code: row.candidate.interestedConcept }];
  const score = isLead ? null : row.candidate.qualificationScore;

  return (
    <tr className="hover:bg-[#fbfcf9]">
      <td className="px-4 py-4">
        {isLead ? (
          <button type="button" onClick={() => onOpenLead(row.lead)} className="text-left font-semibold hover:underline">
            {item.fullName}
          </button>
        ) : (
          <Link href={`/candidates/${row.candidate.id}`} className="font-semibold hover:underline">
            {item.fullName}
          </Link>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge className={isLead ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-800"}>{isLead ? "Lead" : "Aday"}</Badge>
          {!isLead && row.candidate.archivedAt ? <Badge variant="outline">Pasif</Badge> : null}
          <span className="text-xs text-[#65705f]">{item.source}</span>
          {!isLead ? row.candidate.tags.slice(0, 3).map((tag) => <Badge key={tag.id || tag.name} variant="secondary" className="text-[11px]">{tag.name}</Badge>) : null}
        </div>
      </td>
      <td className="px-4">{item.phone}<div className="text-xs text-[#65705f]">{item.email || "E-posta yok"}</div></td>
      <td className="px-4">{item.city}<div className="text-xs text-[#65705f]">{!isLead ? row.candidate.district : ""}</div></td>
      <td className="px-4">{isLead ? row.lead.investmentBudget || "Belirtilmedi" : `${row.candidate.investmentBudget} ${row.candidate.currency}`}</td>
      <td className="px-4">
        <div className="flex flex-wrap gap-1">
          {concepts.map((concept) => <Badge key={concept.id || concept.name} variant="secondary">{concept.name}</Badge>)}
        </div>
      </td>
      <td className="px-4">
        <Badge className={scoreTone(score)}>
          <Star className="mr-1 size-3" />
          {score ? `${score}/10` : "Puansız"}
        </Badge>
      </td>
      <td className="px-4">
        <Badge className="bg-[#ecfbdc] text-[#2f5f20]">{isLead ? leadStatusLabel(row.lead.processStatus || row.lead.status) : row.candidate.status}</Badge>
        <div className="mt-1">{isLead ? <Badge variant="secondary">{leadCategoryLabel(row.lead.leadCategory)}</Badge> : <Badge className="bg-rose-100 text-rose-800">{row.candidate.temperature}</Badge>}</div>
      </td>
      <td className="px-4">{latestContact}</td>
      <td className="px-4">
        {task ? (
          isLead ? (
            <button type="button" onClick={() => onOpenLead(row.lead)} className="inline-flex items-center gap-1 text-sm font-medium text-[#17201b] hover:underline">
              <CalendarClock className="size-4" />
              {task.title}
            </button>
          ) : (
            <Link href={`/candidates/${row.candidate.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-[#17201b] hover:underline">
              <CalendarClock className="size-4" />
              {task.title}
            </Link>
          )
        ) : (
          <span className="text-[#65705f]">Planlı aksiyon yok</span>
        )}
        <div className="text-xs text-[#65705f]">{task ? formatDate(task.dueDate) : formatDate(isLead ? row.lead.nextFollowUpAt : row.candidate.nextFollowUpAt)}</div>
      </td>
    </tr>
  );
}

function CandidateScoreDistributionBox({ distribution, selected, onSelect }: { distribution: CandidateScoreDistribution; selected: string; onSelect: (range: string) => void }) {
  const items = [
    ["1-3", distribution.score1To3],
    ["4-5", distribution.score4To5],
    ["6-7", distribution.score6To7],
    ["8-10", distribution.score8To10],
  ] as const;

  return (
    <div className="border-t border-[#dfe4dc] pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-[#17201b]">Yatırımcı puanı</span>
        {items.map(([label, value]) => (
          <button key={label} type="button" aria-pressed={selected === label} onClick={() => onSelect(label)} className={`inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded border px-2 ${selected === label ? "border-[#17201b] bg-[#17201b] text-white" : "border-[#d3d9cf] bg-white text-[#17201b] hover:bg-[#edf0e9]"}`}>
            <span className="text-xs">{label} puan:</span>
            <span className="font-semibold">{value}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Select({ value, set, items, label, includeAll = true, labels }: { value: string; set: (value: string) => void; items: string[]; label: string; includeAll?: boolean; labels?: Partial<Record<string, string>> }) {
  return (
    <select aria-label={label} value={value} onChange={(event) => set(event.target.value)} className="h-11 rounded-lg border border-[#d3d9cf] bg-white px-3 text-sm">
      {includeAll ? <option>{ALL}</option> : null}
      {items.map((item) => <option key={item} value={item}>{labels?.[item] ?? item}</option>)}
    </select>
  );
}

function scoreTone(value: number | null) {
  if (!value) return "bg-[#eef2ea] text-[#65705f]";
  if (value >= 8) return "bg-emerald-100 text-emerald-800";
  if (value >= 5) return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-800";
}

function latestCandidateContactText(candidate: Candidate) {
  const latestInteraction = candidate.interactions[0];
  if (latestInteraction) return `${latestInteraction.interactionType} - ${relativeTime(latestInteraction.interactionDate)}`;
  if (!candidate.lastContactAt) return "Henüz görüşme yok";
  return formatDate(candidate.lastContactAt);
}

function latestLeadContactText(lead: LeadView) {
  const latestActivity = lead.activities[0];
  if (latestActivity) return `${latestActivity.type} - ${relativeTime(latestActivity.createdAt)}`;
  if (!lead.lastContactAt) return "Henüz görüşme yok";
  return formatDate(lead.lastContactAt);
}

function nextOpenTask(candidate: Candidate) {
  return candidate.tasks.find((task) => !task.completedAt && !["Tamamlandı", "İptal"].includes(task.status));
}

function nextLeadTask(lead: LeadView) {
  return lead.tasks?.find((task) => !task.completedAt && !["Tamamlandı", "İptal"].includes(task.status));
}

function rowScore(row: UnifiedRow) {
  return row.type === "candidate" ? row.candidate.qualificationScore ?? 0 : 0;
}

function rowFollowUp(row: UnifiedRow) {
  return row.type === "candidate" ? row.candidate.nextFollowUpAt : row.lead.nextFollowUpAt;
}

function rowContactDate(row: UnifiedRow) {
  if (row.type === "candidate") return row.candidate.interactions[0]?.interactionDate || row.candidate.lastContactAt;
  return row.lead.activities[0]?.createdAt || row.lead.lastContactAt;
}

function contactDateValue(row: UnifiedRow) {
  const value = rowContactDate(row);
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function dateValue(value?: string) {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
}

function MultiFilter({
  title,
  items,
  selected,
  setSelected,
  footer,
}: {
  title: string;
  items: string[];
  selected: string[];
  setSelected: (value: string[]) => void;
  footer?: React.ReactNode;
}) {
  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed border-[#d3d9cf] p-3 text-sm text-[#65705f]">
        {title}: seçenek yok
        {footer ? <div className="mt-3">{footer}</div> : null}
      </div>
    );
  }

  return (
    <fieldset className="rounded-lg border border-[#d3d9cf] bg-[#f8faf6] p-3">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => {
          const active = selected.includes(item);

          return (
            <button
              key={item}
              type="button"
              onClick={() => setSelected(active ? selected.filter((value) => value !== item) : [...selected, item])}
              className={`rounded-md border px-3 py-1 text-xs font-medium ${active ? "border-[#17201b] bg-[#17201b] text-white" : "border-[#d3d9cf] bg-white text-[#364036]"}`}
            >
              {item}
            </button>
          );
        })}
      </div>
      {footer ? <div className="mt-3">{footer}</div> : null}
    </fieldset>
  );
}

function Modal({ title, description, onClose, children }: { title: string; description: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-[#17201b]/40 p-3 backdrop-blur-sm md:items-center md:justify-center">
      <div className="max-h-[92vh] w-full overflow-auto rounded-lg bg-white md:max-w-5xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4">
          <div>
            <h3 className="text-lg font-semibold">{title}</h3>
            <p className="text-sm text-[#65705f]">{description}</p>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose}><X className="size-4" /></Button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
