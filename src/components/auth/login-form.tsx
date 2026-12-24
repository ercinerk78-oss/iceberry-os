"use client";

import { useActionState } from "react";
import { ArrowRight, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { login } from "@/app/login/actions";
import { Button } from "@/components/ui/button";

const fieldClass = "h-12 w-full min-w-0 rounded-md border border-[#cfdae3] bg-white pl-10 pr-3 text-base text-[#26333d] outline-none transition placeholder:text-[#83919b] focus:border-[#008fc9] focus:ring-2 focus:ring-[#008fc9]/15 aria-invalid:border-[#c8104b]";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, { error: "" });
  const errorId = state.error ? "login-error" : undefined;
  return <form action={action} aria-busy={pending} className="space-y-5">
    <div>
      <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[#344957]">E-posta</label>
      <div className="relative"><Mail aria-hidden="true" className="pointer-events-none absolute left-3 top-4 size-4 text-[#708694]" /><input id="login-email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} required aria-invalid={Boolean(state.error)} aria-describedby={errorId} className={fieldClass} placeholder="ornek@iceberry.com.tr" /></div>
    </div>
    <div>
      <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-[#344957]">Şifre</label>
      <div className="relative"><LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3 top-4 size-4 text-[#708694]" /><input id="login-password" name="password" type="password" autoComplete="current-password" required aria-invalid={Boolean(state.error)} aria-describedby={errorId} className={fieldClass} /></div>
    </div>
    <label className="flex min-h-6 cursor-pointer items-center gap-2.5 text-sm text-[#526371]"><input name="remember" type="checkbox" className="size-4 shrink-0 accent-[#0077ac]" />Beni hatırla</label>
    {state.error ? <p id="login-error" role="alert" className="rounded-md border border-[#f6c9d7] bg-[#fff2f6] p-3 text-sm leading-5 text-[#a80d40]">{state.error}</p> : null}
    <Button type="submit" className="h-12 w-full gap-2 rounded-md bg-[#0077ac] text-sm font-semibold text-white hover:bg-[#00628e] focus-visible:ring-[#008fc9]/30" disabled={pending}>
      {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
      {pending ? "Giriş yapılıyor…" : "Giriş Yap"}
      {!pending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
    </Button>
  </form>;
}

