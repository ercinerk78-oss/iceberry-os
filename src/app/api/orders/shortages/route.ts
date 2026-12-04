import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { loadCustomerShortages } from "@/lib/order-shortage-tracking-service";
import { reportError } from "@/lib/error-reporting";

export async function GET(request: Request) {
  const user = await currentUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return NextResponse.json({ error: "Oturum açmalısınız." }, { status: 401, headers });
  if (!["orders", "warehouse"].some(permission => hasPermissionWithOverrides(user.role, permission as "orders" | "warehouse", user.permissions))) return NextResponse.json({ error: "Bu kayıtları görüntüleme yetkiniz yok." }, { status: 403, headers });
  const query = new URL(request.url).searchParams;
  const branchId = query.get("branchId") || undefined, salesCustomerId = query.get("salesCustomerId") || undefined, excludeOrderId = query.get("excludeOrderId") || undefined;
  if (!!branchId === !!salesCustomerId || [branchId, salesCustomerId, excludeOrderId].some(value => value && value.length > 100)) return NextResponse.json({ error: "Tek bir müşteri seçin." }, { status: 400, headers });
  try { return NextResponse.json({ items: await loadCustomerShortages({ branchId, salesCustomerId, excludeOrderId }) }, { headers }); }
  catch (error) { reportError("CUSTOMER_SHORTAGES_READ_FAILED", error); return NextResponse.json({ error: "Önceki eksik sevkler kontrol edilemedi." }, { status: 503, headers }); }
}
