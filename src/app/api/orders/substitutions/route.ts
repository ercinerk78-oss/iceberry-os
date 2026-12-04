import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { getSubstitutionOptions } from "@/lib/shortage-substitution-service";
import { SubstitutionError } from "@/lib/shortage-substitution";
import { reportError } from "@/lib/error-reporting";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Oturum açmalısınız." }, { status: 401, headers });
  if (!hasPermissionWithOverrides(user.role, "order_admin", user.permissions)) return NextResponse.json({ error: "Sipariş yönetimi yetkiniz yok." }, { status: 403, headers });
  const params = new URL(request.url).searchParams;
  const orderId = params.get("orderId") ?? "", itemId = params.get("itemId") ?? "", query = params.get("q") ?? "";
  if (!orderId || !itemId || orderId.length > 100 || itemId.length > 100 || query.length > 100) return NextResponse.json({ error: "Sipariş ve ürün seçin." }, { status: 400, headers });
  try { return NextResponse.json(await getSubstitutionOptions(orderId, itemId, query), { headers }); }
  catch (error) {
    if (error instanceof SubstitutionError) return NextResponse.json({ error: error.message }, { status: 400, headers });
    reportError("SHORTAGE_SUBSTITUTION_OPTIONS_FAILED", error);
    return NextResponse.json({ error: "Muadil siparişler okunamadı." }, { status: 503, headers });
  }
}
