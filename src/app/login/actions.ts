"use server";

import { redirect } from "next/navigation";

import { audit, clearSession, currentUser, setSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { homeForRole, normalizePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { authSecret } from "@/lib/auth-secret";
import { loginSchema } from "@/lib/validations/login";

export type LoginState = { error: string };

export async function login(_state: LoginState, fd: FormData): Promise<LoginState> {
  if (!authSecret()) return { error: "Giriş geçici olarak kullanılamıyor. Yöneticinizle görüşün." };
  const parsed = loginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: "E-posta veya şifre hatalı." };

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLocaleLowerCase("tr-TR") },
    include: { roleRecord: { select: { permissions: true } } },
  });

  const passwordValid = await verifyPassword(parsed.data.password, user?.passwordHash);
  if (!user || user.archivedAt || !passwordValid) {
    return { error: "E-posta veya şifre hatalı." };
  }
  if (!user.isActive) return { error: "Kullanıcı hesabınız pasif durumda. Yöneticinizle görüşün." };

  const permissions = normalizePermissions([
    ...normalizePermissions(user.roleRecord?.permissions, user.role),
    ...(user.orderAccess ? ["orders"] : []),
  ], user.role);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await setSession({ id: user.id, role: user.role, passwordHash: user.passwordHash, permissions }, fd.get("remember") === "on");
  await audit("LOGIN", "User", user.id, "Kullanıcı giriş yaptı.", user.id);
  redirect(homeForRole(user.role));
}

export async function logout() {
  const userCookie = await currentUser();
  if (userCookie) await audit("LOGOUT", "User", userCookie.id, "Kullanıcı çıkış yaptı.", userCookie.id);
  await clearSession();
  redirect("/login");
}
