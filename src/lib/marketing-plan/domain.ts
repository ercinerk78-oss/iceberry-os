import { z } from "zod";

export const marketingMonths = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const marketingPriorities = { LOW: "Düşük", MEDIUM: "Orta", HIGH: "Yüksek", CRITICAL: "Çok yüksek" } as const;
export const canEditMarketingPlan = (role: string) => ["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(role);
const text = z.string().trim().max(4000);
export const marketingEntrySchema = z.object({
  id: z.string().max(100).optional(), version: z.number().int().nonnegative().optional(),
  year: z.number().int().min(2020).max(2100), month: z.number().int().min(1).max(12),
  kind: z.enum(["EVENT", "MONTHLY"]), date: z.string().max(10), title: z.string().trim().min(2).max(500),
  category: text, featuredProduct: text, campaignIdea: text, notes: text, season: text,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
}).strict().superRefine((value, ctx) => {
  if (value.id && value.version === undefined) ctx.addIssue({ code: "custom", message: "Kayıt sürümü eksik." });
  if (value.kind === "EVENT") {
    const date = new Date(`${value.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.date || date.getUTCFullYear() !== value.year || date.getUTCMonth() + 1 !== value.month)
      ctx.addIssue({ code: "custom", message: "Etkinlik tarihi seçilen yıl ve ay ile aynı olmalı." });
  } else if (value.date !== "") ctx.addIssue({ code: "custom", message: "Aylık planda gün tarihi kullanılmaz." });
});
export type MarketingEntryInput = z.infer<typeof marketingEntrySchema>;
export type MarketingEntryView = MarketingEntryInput & { id: string; version: number };
