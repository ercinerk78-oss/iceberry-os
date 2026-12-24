import { ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return <main className="flex min-h-dvh flex-col items-center justify-center border-t-4 border-[#0098d3] bg-[#f5f8fb] px-4 py-8 text-[#26333d] sm:py-12">
    <div className="w-full max-w-[420px]">
      <div className="mb-7 flex justify-center"><BrandLogo /></div>
      <section aria-labelledby="login-heading" className="overflow-hidden rounded-lg border border-[#e0e8ef] bg-white shadow-[0_8px_32px_rgba(28,57,78,0.05)]">
        <div className="flex h-1" aria-hidden="true"><span className="w-3/4 bg-[#0098d3]" /><span className="flex-1 bg-[#ed145b]" /></div>
        <div className="px-6 py-7 sm:px-8 sm:py-8">
          <h1 id="login-heading" className="mb-6 text-2xl font-semibold">Hoş geldiniz</h1>
          <LoginForm />
        </div>
      </section>
      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#617482]"><ShieldCheck className="size-4 shrink-0 text-[#0077ac]" aria-hidden="true" />Güvenli Iceberry operasyon erişimi</p>
      <div className="mt-4 text-center text-xs"><span className="font-semibold text-[#0077ac]">Iceberry</span><span className="font-semibold text-[#c8104b]"> OS</span></div>
    </div>
  </main>;
}

