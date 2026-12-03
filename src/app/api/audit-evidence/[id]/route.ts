import { NextRequest } from "next/server";

import { apiAuthorization } from "@/lib/api-authorization";
import { accessibleBranchIds } from "@/lib/branch-access";
import { documentResponseHeaders } from "@/lib/document-response";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await apiAuthorization("operations");
  if (access.response) return access.response;
  const branchIds = await accessibleBranchIds(access.user.id, access.user.role);
  const { id } = await params;
  const evidence = await prisma.auditEvidence.findFirst({
    where: { id, ...(branchIds === null ? {} : { audit: { branchId: { in: branchIds } } }) },
    select: {
      documentId: true,
      audit: { select: { branchId: true } },
    },
  });

  if (!evidence?.documentId) return new Response("Fotoğraf bulunamadı.", { status: 404 });
  const document = await prisma.document.findUnique({ where: { id: evidence.documentId } });
  if (!document || (document.branchId && document.branchId !== evidence.audit.branchId)) return new Response("Fotoğraf bulunamadı.", { status: 404 });

  try {
    const data = await storage.read(document.filePath);
    const download = request.nextUrl.searchParams.get("download") === "1";

    return new Response(new Uint8Array(data), {
      headers: documentResponseHeaders(document.originalFileName, document.mimeType, data.length, download),
    });
  } catch {
    return new Response("Fiziksel fotoğraf bulunamadı.", { status: 404 });
  }
}
