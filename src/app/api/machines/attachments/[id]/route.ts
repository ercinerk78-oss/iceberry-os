import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { apiAuthorization } from "@/lib/api-authorization";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { documentResponseHeaders } from "@/lib/document-response";
import { machineAccess } from "@/lib/machines/domain";
import { attachmentInScope } from "@/lib/machines/file-domain";
import { reportError } from "@/lib/error-reporting";

export const runtime = "nodejs";
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await apiAuthorization("machines.view");
  if (access.response) return access.response;
  const rights = machineAccess(access.user.role, access.user.permissions);
  if (!rights.view) return new Response("Erişim reddedildi.", { status: 403 });
  const branchIds = rights.scoped ? (await prisma.branchUser.findMany({ where: { userId: access.user.id }, select: { branchId: true } })).map(b => b.branchId) : null;
  const file = await prisma.machineAttachment.findFirst({ where: { id: (await params).id, ...(branchIds ? { machine: { currentBranchId: { in: branchIds } } } : {}) }, include: { fault: { select: { branchIdAtFault: true } } } });
  if (!file || !attachmentInScope(file, branchIds)) return new Response("Dosya bulunamadı.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  try {
    const data = await storage.read(file.filePath);
    if (data.length !== file.size || createHash("sha256").update(data).digest("hex") !== file.sha256) throw new Error("Machine file integrity mismatch");
    const preview = request.nextUrl.searchParams.get("preview") === "1" && file.mimeType.startsWith("image/");
    const headers = documentResponseHeaders(file.originalName, file.mimeType, data.length, !preview);
    if (preview) { headers.set("Content-Type", file.mimeType); headers.set("Content-Disposition", (headers.get("Content-Disposition") ?? "attachment").replace(/^attachment/, "inline")); }
    return new Response(new Uint8Array(data), { headers });
  } catch (error) { reportError("MACHINE_ATTACHMENT_READ_FAILED", error); return new Response("Dosya okunamadı veya bütünlük kontrolü başarısız.", { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
}
