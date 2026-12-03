import { currentUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";

export async function apiAuthorization(permission: Permission, loadUser = currentUser) {
  const user = await loadUser();
  if (!user || !user.isActive) return { user: null, response: new Response("Oturum açmanız gerekiyor.", { status: 401, headers: { "Cache-Control": "private, no-store" } }) };
  if (!hasPermission(user.role, permission, user.permissions)) return { user: null, response: new Response("Bu işlemi yapma yetkiniz bulunmuyor.", { status: 403, headers: { "Cache-Control": "private, no-store" } }) };
  return { user, response: null };
}
