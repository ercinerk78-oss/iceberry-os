import Image from "next/image";

export function BrandLogo() {
  return <span className="flex min-w-0 items-center gap-3">
    <Image src="/iceberry-logo.png" alt="Iceberry" width={54} height={64} priority className="h-16 w-[54px] shrink-0 object-contain" />
    <span className="min-w-0"><span className="block text-lg font-bold text-[#26333d]">Iceberry <span className="text-[#008fc9]">OS</span></span><span className="mt-0.5 block text-xs font-medium text-[#6a7884]">Yönetim Paneli</span></span>
  </span>;
}
