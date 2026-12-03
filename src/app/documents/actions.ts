"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { DocumentType } from "@/lib/documents";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { validateDocumentFiles } from "@/lib/validations/document";

export type DocumentActionState = { success: boolean; message: string };

const schema = z.object({
  version: z.string().trim().min(1, "Versiyon zorunludur.").max(30, "Versiyon en fazla 30 karakter olabilir."),
  description: z.string().trim().max(500, "Açıklama en fazla 500 karakter olabilir.").optional().or(z.literal("")),
});

function uploadErrorMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("BLOB_READ_WRITE_TOKEN") || message.includes("BLOB_STORE_ID") || message.includes("Kalıcı dosya depolama") || message.includes("No blob credentials found")) {
    return "Dosya yükleme için kalıcı depolama yapılandırılmamış. Vercel Production ortamında Blob store bağlantısı kontrol edilmelidir.";
  }

  return fallback;
}

function refreshDocumentPaths(document?: { candidateId?: string | null; branchId?: string | null; franchiseeId?: string | null; openingId?: string | null; openingProjectId?: string | null }) {
  if (document?.candidateId) revalidatePath(`/candidates/${document.candidateId}`);
  if (document?.branchId) revalidatePath(`/branches/${document.branchId}`);
  if (document?.franchiseeId) revalidatePath(`/franchisees/${document.franchiseeId}`);
  if (document?.openingId) revalidatePath(`/openings/${document.openingId}`);
  if (document?.openingProjectId) revalidatePath(`/openings/${document.openingProjectId}`);
  revalidatePath("/documents");
}

function refresh(candidateId?: string | null) {
  if (candidateId) revalidatePath(`/candidates/${candidateId}`);
  revalidatePath("/documents");
}

export async function uploadCandidateDocuments(candidateId: string, requestedType: DocumentType, _state: DocumentActionState, formData: FormData): Promise<DocumentActionState> {
  await requirePermission("documents");
  await requirePermission("documents.manage");
  const candidate = await prisma.franchiseCandidate.findFirst({ where: { id: candidateId, archivedAt: null }, select: { id: true } });
  if (!candidate) return { success: false, message: "Franchise adayı bulunamadı." };
  if (!["LOCATION_ANALYSIS_PDF", "LOCATION_ANALYSIS_VISUAL"].includes(requestedType)) return { success: false, message: "Geçersiz doküman türü." };
  const parsed = schema.safeParse({ version: formData.get("version"), description: formData.get("description") });
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Form bilgilerini kontrol edin." };
  const files = formData.getAll("files").filter((value): value is File => value instanceof File && value.size > 0);
  const fileError = validateDocumentFiles(files, requestedType);
  if (fileError) return { success: false, message: fileError };
  const stored: { file: File; fileName: string; filePath: string }[] = [];
  try {
    for (const file of files) stored.push({ file, ...(await storage.save(file)) });
    await prisma.$transaction(stored.map(({ file, fileName, filePath }) => prisma.document.create({
      data: {
        fileName,
        originalFileName: path.basename(file.name),
        filePath,
        mimeType: file.type,
        fileSize: file.size,
        documentType: requestedType,
        version: parsed.data.version,
        description: parsed.data.description || null,
        candidateId,
        uploadedBy: "Sistem Kullanıcısı",
      },
    })));
  } catch (error) {
    await Promise.all(stored.map((file) => storage.remove(file.filePath)));
    return { success: false, message: uploadErrorMessage(error, "Dosyalar yüklenemedi. Lütfen tekrar deneyin.") };
  }
  refresh(candidateId);
  return { success: true, message: `${files.length} dosya başarıyla yüklendi.` };
}

export async function uploadRelatedDocuments(relation: "franchisee" | "branch" | "opening", relationId: string, requestedType: DocumentType, _state: DocumentActionState, formData: FormData): Promise<DocumentActionState> {
  await requirePermission("documents");
  await requirePermission("documents.manage");
  const allowed: DocumentType[] = ["FRANCHISE_AGREEMENT", "LEASE_DOCUMENT", "COMPANY_DOCUMENT", "BRANCH_DEVELOPMENT_STRATEGY", "ARCHITECTURAL_PROJECT", "MALL_APPROVAL", "MUNICIPAL_DOCUMENT", "PRODUCTION_FILE", "SHIPMENT_DOCUMENT", "TRAINING_DOCUMENT", "OPENING_VISUAL", "OTHER"];
  if (!allowed.includes(requestedType)) return { success: false, message: "Geçersiz doküman türü." };

  const legacyOpening = relation === "opening" ? await prisma.branchOpening.findFirst({ where: { id: relationId, archivedAt: null }, select: { id: true } }) : null;
  const projectOpening = relation === "opening" && !legacyOpening ? await prisma.openingProject.findFirst({ where: { id: relationId, archivedAt: null }, select: { id: true } }) : null;
  const exists = relation === "franchisee"
    ? await prisma.franchisee.findFirst({ where: { id: relationId, archivedAt: null } })
    : relation === "branch"
      ? await prisma.branch.findFirst({ where: { id: relationId, archivedAt: null } })
      : legacyOpening || projectOpening;
  if (!exists) return { success: false, message: "Bağlı kayıt bulunamadı." };

  const parsed = schema.safeParse({ version: formData.get("version"), description: formData.get("description") });
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Formu kontrol edin." };
  const files = formData.getAll("files").filter((value): value is File => value instanceof File && value.size > 0);
  const fileError = validateDocumentFiles(files, requestedType);
  if (fileError) return { success: false, message: fileError };
  if (requestedType === "BRANCH_DEVELOPMENT_STRATEGY" && files.some((file) => file.type !== "application/pdf")) return { success: false, message: "Bu eski doküman tipi yalnızca PDF olabilir." };

  const stored: { file: File; fileName: string; filePath: string }[] = [];
  try {
    for (const file of files) stored.push({ file, ...(await storage.save(file)) });
    await prisma.$transaction(stored.map(({ file, fileName, filePath }) => prisma.document.create({
      data: {
        fileName,
        originalFileName: path.basename(file.name),
        filePath,
        mimeType: file.type,
        fileSize: file.size,
        documentType: requestedType,
        version: parsed.data.version,
        description: parsed.data.description || null,
        franchiseeId: relation === "franchisee" ? relationId : null,
        branchId: relation === "branch" ? relationId : null,
        openingId: legacyOpening ? relationId : null,
        openingProjectId: projectOpening ? relationId : null,
        uploadedBy: "Sistem Kullanıcısı",
      },
    })));
  } catch (error) {
    await Promise.all(stored.map((file) => storage.remove(file.filePath)));
    return { success: false, message: uploadErrorMessage(error, "Dosya yüklenemedi.") };
  }
  revalidatePath(`/${relation === "franchisee" ? "franchisees" : relation === "branch" ? "branches" : "openings"}/${relationId}`);
  revalidatePath("/documents");
  return { success: true, message: "Doküman başarıyla yüklendi." };
}

export async function archiveDocument(documentId: string, formData: FormData) {
  await requirePermission("documents");
  await requirePermission("documents.manage");
  void formData;
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) return;
  await prisma.document.update({ where: { id: documentId }, data: { archivedAt: new Date() } });
  refreshDocumentPaths(document);
}

export async function restoreDocument(documentId: string, formData: FormData) {
  await requirePermission("documents");
  await requirePermission("documents.manage");
  void formData;
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) return;
  await prisma.document.update({ where: { id: documentId }, data: { archivedAt: null } });
  refreshDocumentPaths(document);
}

export async function toggleDocumentShared(documentId: string, formData: FormData) {
  await requirePermission("documents");
  await requirePermission("documents.manage");
  void formData;
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) return;
  await prisma.document.update({
    where: { id: documentId },
    data: { customerShared: !document.customerShared, customerSharedAt: document.customerShared ? null : new Date() },
  });
  refreshDocumentPaths(document);
}
