"use server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { captureMarginSnapshot } from "@/lib/product-margin-service";
import { reportError } from "@/lib/error-reporting";

export async function saveMarginSnapshot(_: { message: string }, form: FormData) {
  const user = await requirePermission("stock_manage");
  try {
    const id = z.string().uuid().parse(form.get("submissionId"));
    await prisma.$transaction(tx => captureMarginSnapshot(tx, id, user.id), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
    revalidatePath("/warehouse/profitability");
    revalidatePath("/warehouse/product-margins");
    revalidatePath("/procurement/product-margins");
    return { message: "Güncel stok marjı kaydı saklandı. Kayıt anındaki miktar ve fiyatlar korunur." };
  } catch (error) {
    const reference = reportError("PRODUCT_MARGIN_SNAPSHOT_FAILED", error);
    return { message: `Kayıt saklanamadı. Sayfayı yenileyip tekrar deneyin. Takip kodu: ${reference}` };
  }
}
