import { NextRequest } from "next/server";

import { apiAuthorization } from "@/lib/api-authorization";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { accessibleBranchIds } from "@/lib/branch-access";
import { academyProgramScope } from "@/lib/academy-access";
import { sourceTypeFromUrl } from "@/lib/academy-lms";
import { documentResponseHeaders } from "@/lib/document-response";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await apiAuthorization("academy.view");
  if (access.response) return access.response;
  const user = access.user;
  const { id } = await params;
  const branchIds = await accessibleBranchIds(user.id, user.role);
  const media = await prisma.academyMediaAsset.findFirst({ where: { id, archivedAt: null, program: academyProgramScope(user.id, user.role, branchIds) } });
  if (!media) return new Response("Eğitim içeriği bulunamadı.", { status: 404 });

  if (media.sourceType === "YOUTUBE" || media.sourceType === "VIMEO") {
    if (!media.fileUrl || sourceTypeFromUrl(media.fileUrl) !== media.sourceType) return new Response("Geçersiz eğitim bağlantısı.", { status: 404 });
    return new Response(null, { status: 302, headers: { Location: media.fileUrl, "Cache-Control": "private, no-store" } });
  }

  if (!media.filePath) return new Response("Dosya bağlantısı bulunamadı.", { status: 404 });

  try {
    const data = await storage.read(media.filePath);
    const download = request.nextUrl.searchParams.get("download") === "1";
    const originalName = media.originalFileName || media.fileName || `${media.title}.bin`;
    const headers = documentResponseHeaders(originalName, media.mimeType || "application/octet-stream", data.length, download);
    if (media.mimeType?.startsWith("video/") || media.mimeType?.startsWith("audio/")) {
      headers.set("Content-Type", media.mimeType);
      if (!download) headers.set("Content-Disposition", headers.get("Content-Disposition")!.replace("attachment;", "inline;"));
    }
    return new Response(new Uint8Array(data), {
      headers,
    });
  } catch {
    console.error("[academy] media read failed", { id: media.id });
    return new Response("Fiziksel dosya bulunamadı.", { status: 404 });
  }
}
