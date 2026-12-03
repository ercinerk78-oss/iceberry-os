import { NextResponse } from "next/server";

import { apiAuthorization } from "@/lib/api-authorization";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { documentResponseHeaders } from "@/lib/document-response";

export async function GET(request: Request, { params }: { params: Promise<{ fileName: string }> }) {
  const access = await apiAuthorization("locations.view");
  if (access.response) return access.response;
  const { fileName } = await params;
  const document = await prisma.candidateLocationDocument.findFirst({
    where: { fileName, archivedAt: null, location: { archivedAt: null } },
  });

  if (!document) return new NextResponse("Dosya bulunamadı.", { status: 404 });

  try {
    const data = await storage.read(document.filePath);
    return new NextResponse(new Uint8Array(data), { headers: documentResponseHeaders(document.originalFileName, document.mimeType, data.length, new URL(request.url).searchParams.get("download") === "1") });
  } catch {
    return new NextResponse("Fiziksel dosya bulunamadı.", { status: 404 });
  }
}
