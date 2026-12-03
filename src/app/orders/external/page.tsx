import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";

export default async function ExternalSalesPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  await requirePermission("orders");
  const { draft } = await searchParams;
  redirect(draft ? `/orders?draft=${encodeURIComponent(draft)}` : "/orders?group=retail");
}
