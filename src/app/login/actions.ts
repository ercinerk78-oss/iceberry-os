"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { audit, clearSession, currentUser, setSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { homeForRole, normalizePermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { authSecret } from "@/lib/auth-secret";
import { loginSchema } from "@/lib/validations/login";
import { reserveLoginAttempt } from "@/lib/login-rate-limit";
import { reportError } from "@/lib/error-reporting";

export type LoginState = { error: string };

export async function login(_state: LoginState, fd: FormData): Promise<LoginState> {
  const secret = authSecret();
  if (!secret) return { error: "Giriş geçici olarak kullanılamıyor. Yöneticinizle görüşün." };
  const parsed = loginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: "E-posta veya şifre hatalı." };

  const email = parsed.data.email.toLocaleLowerCase("tr-TR");
  try {
    const budget = await reserveLoginAttempt(email, secret, await headers());
    if (!budget.allowed) {
      return { error: `Çok fazla giriş denemesi yapıldı. Yaklaşık ${Math.ceil(budget.retryAfterSeconds / 60)} dakika sonra tekrar deneyin.` };
    }
  } catch (error) {
    const reference = reportError("LOGIN_RATE_LIMIT_UNAVAILABLE", error);
    return { error: `Giriş geçici olarak kullanılamıyor. Takip kodu: ${reference}` };
  }

  const user = await prisma.user.findUnique({
    where: { email },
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
  await setSession({ id: user.id, role: user.role, passwordHash: user.passwordHash, sessionVersion: user.sessionVersion, permissions }, fd.get("remember") === "on");
  await audit("LOGIN", "User", user.id, "Kullanıcı giriş yaptı.", user.id);
  redirect(homeForRole(user.role));
}

export async function logout() {
  const userCookie = await currentUser();
  if (userCookie) await audit("LOGOUT", "User", userCookie.id, "Kullanıcı çıkış yaptı.", userCookie.id);
  await clearSession();
  redirect("/login");
}
