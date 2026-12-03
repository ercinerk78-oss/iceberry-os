import { reportError } from "@/lib/error-reporting";
import { issueSignedToken } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { privateBlobStoreId } from "@/lib/storage/blob-url";

const payloadSchema = z.object({
  locationId: z.string().min(1),
  documentType: z.string().min(1),
});

const allowedContentTypes = ["application/pdf", "image/jpeg", "image/png"];
const maximumSizeInBytes = 25 * 1024 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const privateStore = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
    const targetStore = privateStore || process.env.BLOB_STORE_ID;
    if (!targetStore) throw new Error("Dosya alanı yapılandırılmamış.");
    const authorize = async (pathname: string, clientPayload: string | null) => {
        await requirePermission("locations.upload_document");
        const parsed = payloadSchema.safeParse(JSON.parse(clientPayload || "{}"));
        if (!parsed.success) throw new Error("Yükleme bilgileri doğrulanamadı.");

        const location = await prisma.candidateLocation.findFirst({
          where: { id: parsed.data.locationId, archivedAt: null },
          select: { id: true },
        });
        if (!location) throw new Error("Lokasyon bulunamadı.");
        if (!pathname.startsWith(`locations/${parsed.data.locationId}/`)) throw new Error("Geçersiz dosya yolu.");
        const fileName = pathname.slice(`locations/${parsed.data.locationId}/`.length);
        if (!/^[a-zA-Z0-9._-]+$/.test(fileName) || [".", ".."].includes(fileName) || pathname.length > 500) throw new Error("Geçersiz dosya adı.");

        return {
          allowedContentTypes,
          maximumSizeInBytes,
          addRandomSuffix: true,
          validUntil: Date.now() + 10 * 60 * 1000,
          tokenPayload: clientPayload,
        };
    };
    const response = await handleUploadPresigned({
          body: body as HandleUploadPresignedBody,
          request,
          getSignedToken: async (pathname, clientPayload) => {
            const policy = await authorize(pathname, clientPayload);
            const token = await issueSignedToken({ storeId: targetStore, pathname, operations: ["put"], validUntil: policy.validUntil, allowedContentTypes, maximumSizeInBytes });
            return { token, urlOptions: { addRandomSuffix: true, allowOverwrite: false, allowedContentTypes, maximumSizeInBytes } };
          },
        });

    return NextResponse.json(response);
  } catch (error) {
    reportError("LOCATIONS_BLOB_UPLOAD_TOKEN_FAILED", error);
    return NextResponse.json({ error: "Dosya yükleme yetkisi oluşturulamadı." }, { status: 400 });
  }
}
