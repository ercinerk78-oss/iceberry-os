"use server";
import { requirePermission } from "@/lib/auth";
import { deleteRequestedTestOrders } from "@/lib/test-order-cleanup";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { reportError } from "@/lib/error-reporting";

export async function deleteTestOrders(formData: FormData) {
  const user = await requirePermission("order_admin");
  if (user.role !== "GENERAL_MANAGER") throw new Error("Yalnız genel müdür bu işlemi yapabilir.");
  if (formData.get("confirmation") !== "DELETE_FOUR_TEST_ORDERS") throw new Error("Silme onayı gerekli.");
  let result: string;
  try {
    const count = await deleteRequestedTestOrders(user.id);
    result = `deleted=${count}`;
  } catch (error) {
    reportError("TEST_ORDER_CLEANUP_FAILED", error);
    result = "blocked=1";
  }
  revalidatePath("/orders", "layout");
  redirect(`/orders/admin/test-cleanup?${result}`);
}
