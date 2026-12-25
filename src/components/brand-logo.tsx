import Image from "next/image";

export function BrandLogo({ dark = false }: { dark?: boolean }) {
  return <span className="flex min-w-0 items-center gap-3">
    <Image src="/iceberry-logo.png" alt="Iceberry" width={54} height={64} priority className="h-16 w-[54px] shrink-0 object-contain" />
    <span className="min-w-0"><span className={`block text-lg font-bold ${dark ? "text-white" : "text-[#26333d]"}`}>Iceberry <span className={dark ? "text-[#7ed7fa]" : "text-[#008fc9]"}>OS</span></span><span className={`mt-0.5 block text-xs font-medium ${dark ? "text-[#b7c6cf]" : "text-[#6a7884]"}`}>Yönetim Paneli</span></span>
  </span>;
}
