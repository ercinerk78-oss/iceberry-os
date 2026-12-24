"use server";

import { reportError } from "@/lib/error-reporting";
import { revalidatePath } from "next/cache";

import { activeLeadWhere } from "@/lib/active-records";
import { requireUser } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { leadCategoryLabel, leadStatusLabel } from "@/lib/leads";
import { prisma } from "@/lib/prisma";
import { parseMultiValue, replaceCandidateConcepts, replaceLeadConcepts } from "@/lib/qualification";
import { normalizeEmail, normalizePhone } from "@/lib/search";
import {
  leadActivitySchema,
  leadCategoryChangeSchema,
  leadSchema,
  leadStatusSchema,
  type LeadActionState,
} from "@/lib/validations/lead";

const stringOrNull = (value?: string) => value || null;

const refresh = (id?: string) => {
  revalidatePath("/leads");
  revalidatePath("/candidates");
  revalidatePath("/appointments");
  revalidatePath("/appointments/list");
  if (id) revalidatePath(`/leads/${id}`);
  revalidatePath("/");
  revalidatePath("/dashboard");
};

export async function createLead(_: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const parsed = leadSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { success: false, message: "Lütfen formdaki hataları düzeltin.", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const data = parsed.data;
    const concepts = parseMultiValue(formData.getAll("concepts"));
    const selectedConcepts = concepts.length ? concepts : [data.requestedConcept];
    const normalizedPhone = normalizePhone(data.phone);
    const normalizedEmail = normalizeEmail(data.email);
    const duplicate = await prisma.lead.findFirst({
      where: activeLeadWhere({
        OR: [
          ...(normalizedPhone ? [{ normalizedPhone }] : []),
          ...(normalizedEmail ? [{ normalizedEmail }] : []),
          { phone: data.phone },
          ...(data.email ? [{ email: { equals: data.email, mode: "insensitive" as const } }] : []),
        ],
      }),
      select: { id: true, fullName: true },
    });

    if (duplicate) {
      return {
        success: false,
        message: `${duplicate.fullName} adında mevcut bir lead bulundu. Varsayılan olarak ikinci lead oluşturulmadı.`,
        leadId: duplicate.id,
        redirectHref: `/candidates?leadId=${duplicate.id}`,
        linkLabel: "Mevcut kaydı aç",
      };
    }

    await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({
        data: {
          ...data,
          requestedConcept: selectedConcepts[0] || data.requestedConcept,
          email: data.email || null,
          normalizedPhone: normalizedPhone || null,
          normalizedEmail: normalizedEmail || null,
          investmentBudget: stringOrNull(data.investmentBudget),
          description: stringOrNull(data.description),
          status: "NEW",
          processStatus: "NEW",
          activities: {
            create: {
              type: "CREATE",
              description: `${data.source} kaynağından yeni lead kaydı oluştu.`,
            },
          },
        },
      });
      await replaceLeadConcepts(tx, lead.id, selectedConcepts);
    });

    refresh();
    return { success: true, message: "Lead başarıyla Franchise Adayları ekranına eklendi." };
  } catch {
    return { success: false, message: "Lead kaydedilemedi." };
  }
}

export async function updateLead(leadId: string, _: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const user = await requireUser();
  if (!["leads", "appointments"].some(permission => hasPermissionWithOverrides(user.role, permission as "leads" | "appointments", user.permissions))) return { success: false, message: "Aday bilgilerini düzenleme yetkiniz yok." };
  const parsed = leadSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { success: false, message: "Lütfen formdaki hataları düzeltin.", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const data = parsed.data;
    const concepts = parseMultiValue(formData.getAll("concepts"));
    const selectedConcepts = concepts.length ? concepts : [data.requestedConcept];
    const manualFields = ["fullName", "phone", "email", "city", "investmentBudget", "requestedConcept", "description"];

    await prisma.$transaction(async (tx) => {
      const previous = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { requestedConcept: true } });
      await tx.lead.update({
        where: { id: leadId },
        data: {
          ...data,
          requestedConcept: selectedConcepts[0] || data.requestedConcept,
          email: data.email || null,
          normalizedPhone: normalizePhone(data.phone) || null,
          normalizedEmail: normalizeEmail(data.email) || null,
          investmentBudget: stringOrNull(data.investmentBudget),
          description: stringOrNull(data.description),
          manualOverrideFields: JSON.stringify(manualFields),
          activities: {
            create: {
              type: "LEAD_UPDATED",
              description: `${user.name} lead bilgilerini manuel güncelledi.`,
            },
          },
        },
      });
      if (concepts.length || previous.requestedConcept !== data.requestedConcept) await replaceLeadConcepts(tx, leadId, selectedConcepts);
    });

    refresh(leadId);
    return { success: true, message: "Lead bilgileri güncellendi." };
  } catch {
    return { success: false, message: "Lead güncellenemedi." };
  }
}

export async function addLeadActivity(leadId: string, _: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const user = await requireUser();
  const parsed = leadActivitySchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { success: false, message: "Aktivite bilgilerini kontrol edin.", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    await prisma.leadActivity.create({
      data: {
        leadId,
        type: parsed.data.type,
        description: `${parsed.data.description} (${user.name})`,
      },
    });
    await prisma.lead.update({ where: { id: leadId }, data: { lastContactAt: new Date() } });
    refresh(leadId);

    return { success: true, message: "Aktivite kaydedildi." };
  } catch {
    return { success: false, message: "Aktivite kaydedilemedi." };
  }
}

export async function archiveLeadWithReason(leadId: string, _: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const user = await requireUser();
  const reason = String(formData.get("reason") || "").trim();
  if (reason.length < 5) return { success: false, message: "Silme nedeni en az 5 karakter olmalıdır." };

  try {
    await prisma.$transaction([
      prisma.lead.update({
        where: { id: leadId },
        data: {
          status: "CLOSED",
          processStatus: "CLOSED",
          leadCategory: "UNPRODUCTIVE",
          invalidReasonDetail: reason,
        },
      }),
      prisma.leadActivity.create({
        data: {
          leadId,
          type: "LEAD_ARCHIVED",
          description: `${user.name} lead kaydını sildi/arşivledi. Neden: ${reason}`,
        },
      }),
    ]);
    refresh(leadId);

    return { success: true, message: "Kayıt aday listesinden kaldırıldı." };
  } catch (error) {
    reportError("LEADS_ARCHIVE_FAILED", error);
    return { success: false, message: "Kayıt silinemedi. Lütfen tekrar deneyin." };
  }
}

export async function changeLeadStatus(leadId: string, status: string) {
  const user = await requireUser();
  const parsed = leadStatusSchema.safeParse(status);

  if (!parsed.success) return { success: false, message: "Geçersiz lead durumu." };

  try {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { status: true, processStatus: true },
    });
    if (!lead) return { success: false, message: "Lead bulunamadı." };

    await prisma.$transaction([
      prisma.lead.update({
        where: { id: leadId },
        data: { status: parsed.data, processStatus: parsed.data },
      }),
      prisma.leadActivity.create({
        data: {
          leadId,
          type: "STATUS_CHANGE",
          description: `${user.name} lead durumunu ${leadStatusLabel(lead.processStatus || lead.status)} -> ${leadStatusLabel(parsed.data)} olarak değiştirdi.`,
        },
      }),
    ]);
    refresh(leadId);

    return { success: true, message: "Lead durumu güncellendi." };
  } catch {
    return { success: false, message: "Lead durumu güncellenemedi." };
  }
}

export async function changeLeadCategory(leadId: string, formData: FormData) {
  const user = await requireUser();
  const parsed = leadCategoryChangeSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { success: false, message: "Lead kategorisi bilgilerini kontrol edin.", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { leadCategory: true },
    });
    if (!lead) return { success: false, message: "Lead bulunamadı." };

    const data = parsed.data;
    await prisma.$transaction([
      prisma.lead.update({
        where: { id: leadId },
        data: {
          leadCategory: data.leadCategory,
          invalidReason: data.leadCategory === "INVALID_FORM" ? data.invalidReason || null : undefined,
          invalidReasonDetail: data.leadCategory === "INVALID_FORM" ? stringOrNull(data.invalidReasonDetail) : undefined,
        },
      }),
      prisma.leadActivity.create({
        data: {
          leadId,
          type: "CATEGORY_CHANGE",
          description: `${user.name} lead kategorisini ${leadCategoryLabel(lead.leadCategory)} -> ${leadCategoryLabel(data.leadCategory)} olarak değiştirdi.`,
        },
      }),
    ]);
    refresh(leadId);

    return { success: true, message: "Lead kategorisi güncellendi." };
  } catch {
    return { success: false, message: "Lead kategorisi güncellenemedi." };
  }
}

export async function convertLead(leadId: string, options: { revalidate?: boolean } = {}) {
  const user = await requireUser();
  const shouldRevalidate = options.revalidate ?? true;

  try {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        concepts: { include: { concept: true } },
        candidateLocations: true,
      },
    });
    if (!lead) return { success: false, message: "Lead bulunamadı." };
    if (lead.convertedCandidateId) {
      return { success: true, message: "Lead daha önce adaya dönüştürülmüş.", candidateId: lead.convertedCandidateId };
    }

    const selectedConcepts = lead.concepts.length ? lead.concepts.map((item) => item.concept.name) : [lead.requestedConcept];
    const candidate = await prisma.$transaction(async (tx) => {
      const created = await tx.franchiseCandidate.create({
        data: {
          fullName: lead.fullName,
          phone: lead.phone,
          whatsapp: lead.source === "WhatsApp" ? lead.phone : null,
          email: lead.email,
          city: lead.city,
          country: "Türkiye",
          investmentBudget: lead.investmentBudget || "Belirtilmedi",
          currency: "TRY",
          interestedConcept: selectedConcepts[0] || lead.requestedConcept,
          source: lead.source,
          status: "Yeni Lead",
          temperature: "Ilık",
          assignedUserId: lead.assignedUserId || user.name,
          generalNotes: lead.description || "Lead kaydı üzerinden franchise adayına dönüştürüldü.",
          timelineEvents: {
            create: {
              eventType: "LEAD_CONVERTED",
              title: "Lead adaya dönüştürüldü",
              description: `${user.name} lead kaydını franchise adayına dönüştürdü.`,
              actorName: user.name,
            },
          },
        },
      });
      await replaceCandidateConcepts(tx, created.id, selectedConcepts);
      if (lead.candidateLocations.length) {
        await tx.candidateLocationMatch.createMany({
          data: lead.candidateLocations.map((match) => ({
            candidateId: created.id,
            locationId: match.locationId,
            matchStatus: match.matchStatus,
            assignedByUserId: match.assignedByUserId,
            presentedAt: match.presentedAt,
            nextFollowUpAt: match.nextFollowUpAt,
            notes: match.notes,
          })),
          skipDuplicates: true,
        });
      }
      await tx.lead.update({
        where: { id: leadId },
        data: {
          status: "CONVERTED_TO_CANDIDATE",
          processStatus: "CONVERTED_TO_CANDIDATE",
          convertedCandidateId: created.id,
        },
      });
      await tx.leadActivity.create({
        data: {
          leadId,
          type: "LEAD_CONVERTED",
          description: `${user.name} lead kaydını franchise adayına dönüştürdü.`,
        },
      });

      return created;
    });
    if (shouldRevalidate) {
      refresh(leadId);
      revalidatePath("/candidates");
      revalidatePath("/pipeline");
    }

    return { success: true, message: "Lead başarıyla franchise adayına dönüştürüldü.", candidateId: candidate.id };
  } catch {
    return { success: false, message: "Lead adaya dönüştürülemedi." };
  }
}
