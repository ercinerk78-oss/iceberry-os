"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { audit, requireCentralOrderMutationPermission } from "@/lib/auth";
import { approveOrder } from "@/lib/order-service";
import { reportError } from "@/lib/error-reporting";

const publicApprovalErrors = new Set([
  "Sipariş bulunamadı.", "Bu sipariş onaylanabilir durumda değil.",
  "Ticimax değişikliği incelenmeden sipariş onaylanamaz.",
  "Yeterli kullanılabilir stok yok.", "Rezervasyon miktarı sıfırdan büyük olmalıdır.",
]);

export async function approveOrderAction(id: string, previous: { ok: boolean; message: string }) {
  const user = await requireCentralOrderMutationPermission();
  try {
    await approveOrder(id);
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
    const reference = reportError("ORDER_APPROVAL_FAILED", error);
    const message = code === "P2028" || code === "P2034"
      ? "Onay işlemi zaman aşımına uğradı veya eşzamanlı işlemle çakıştı. İşlem geri alındı; tekrar deneyebilirsiniz."
      : error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientInitializationError
        ? "Veritabanına erişilirken bir sorun oluştu. Siparişi kontrol edip tekrar deneyin."
        : error instanceof Error && publicApprovalErrors.has(error.message) ? error.message : "Sipariş onaylanamadı. Lütfen tekrar deneyin.";
    return { ...previous, ok: false, message: `${message} Hata takip kodu: ${reference}` };
  }
  await audit("ORDER_APPROVED", "FranchiseOrder", id, "Sipariş onaylandı ve stok rezerve edildi.", user.id).catch(error => reportError("ORDER_APPROVAL_AUDIT_FAILED", error));
  for (const path of ["/orders/admin", `/orders/admin/${id}`, "/warehouse/orders", `/warehouse/orders/${id}`, "/warehouse/stock", "/warehouse/movements", "/orders"]) revalidatePath(path);
  return { ok: true, message: "Sipariş onaylandı ve stok rezerve edildi." };
}
