import { NextRequest } from "next/server";
import { apiAuthorization } from "@/lib/api-authorization";
import { documentResponseHeaders } from "@/lib/document-response";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await apiAuthorization("documents");
  if (access.response) return access.response;
  const { id } = await params;
  const document = await prisma.document.findUnique({ where: { id } });
  if (!document) return new Response("Dosya bulunamadı.", { status: 404 });
  try {
    const data = await storage.read(document.filePath);
    return new Response(new Uint8Array(data), {
      headers: documentResponseHeaders(document.originalFileName, document.mimeType, data.byteLength, request.nextUrl.searchParams.get("download") === "1"),
    });
  } catch {
    return new Response("Fiziksel dosya bulunamadı.", { status: 404 });
  }
}
