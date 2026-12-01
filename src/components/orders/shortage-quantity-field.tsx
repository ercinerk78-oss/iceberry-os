"use client";

export function ShortageQuantityField({ name, unit, quantity, value, onChange }: {
  name: string; unit: string; quantity: number; value?: number; onChange: (value?: number) => void;
}) {
  return <label className="flex max-w-full flex-wrap items-center gap-2 text-sm font-semibold text-rose-800">
    Eksik miktar
    <input aria-label={`${name} eksik miktar`} type="number" inputMode="decimal" min="0" max={quantity} step="any" value={value ?? ""}
      onChange={event => onChange(event.target.value === "" ? undefined : event.target.valueAsNumber)}
      className="h-10 w-28 rounded border border-rose-400 bg-white px-2 text-gray-950" />
    <span>{unit}</span>
  </label>;
}
