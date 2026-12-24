export const HOTEL_COUNT_WAREHOUSE = "__HOTEL_COUNT_WAREHOUSE__";
export const hotelCountProductNames = [
  "BOBAJOY BLUEBERRY KOVA 4 KG", "BOBAJOY ÇİKOLATA KOVA 4 KG", "BOBAJOY ÇİLEK KOVA 4 KG", "BOBAJOY ELMA KOVA 4 KG",
  "BOBAJOY KARAMEL KOVA 4 KG", "BOBAJOY LİÇİ KOVA 4 KG", "BOBAJOY MANGO KOVA 4 KG", "BOBAJOY NANE KOVA 4 KG",
  "ÇİLEK HİNDİSTAN MAGİC SİMLİ İÇECEK TOZU PKT 1 KG", "ÇİLEKLİ SOFT DONDURMA KARIŞIMI KOLİ 12*750GR",
  "FRAPPE ICEBERRY ÇİKOLATALI 1 kg", "FRAPPE ICEBERRY SADE 1KG", "FROZEN YOGURT KARIŞIMI KOLİ 12*750GR",
  "KAKAOLU SOFT DONDURMA KARIŞIMI KOLİ 12*750GR", "MANGO MAGİC SİMLİ İÇECEK TOZU PKT 1 KG",
  "MİLKSHAKE ANTEP FISTIK 1 KG", "MİLKSHAKE BLACK COOKİES OREO 1KG", "MİLKSHAKE ÇİKOLATA 1KG", "MİLKSHAKE ÇİLEK 1KG",
  "MİLKSHAKE LOTUS KOLİ 1KG", "MİLKSHAKE MUZ 1KG", "MİLKSHAKE VANİLYA 1KG",
  "ŞELALE ÇİKOLATASI CALLEİ EXTRA SÜTLÜ TENEKE", "STRAWBERRY MAGİC SİMLİ İÇECEK TOZU PKT 1 KG",
  "TROPICAL MAGİC SİMLİ İÇECEK TOZU PKT 1 KG", "VANİLYALI SOFT DONDURMA KARIŞIMI KOLİ 12*750GR",
] as const;

export function countCatalogKey(value: string) {
  return value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]/g, "");
}
const hotelProducts = new Set(hotelCountProductNames.map(countCatalogKey));
export function isHotelCountProduct(product: { name: string }) { return hotelProducts.has(countCatalogKey(product.name)); }
export function isHotelCountWarehouse(warehouse?: { name: string; code?: string | null }) {
  return !!warehouse && (warehouse.code === "OTEL-DEPO" || ["oteldepo", "oteldeposu", "iceberryoteldepo"].includes(countCatalogKey(warehouse.name)));
}
export type CountWarehouse = { id: string; name: string; code: string | null; type: string; city: string; isActive: boolean; archivedAt: Date | null };
export function countWarehouseOptions(warehouses: CountWarehouse[]) {
  const active = warehouses.filter(row => row.isActive && !row.archivedAt);
  const named = active.filter(row => ["merkezdepo", "iceberrymerkezdepo"].includes(countCatalogKey(row.name)));
  const candidates = named.length ? named : active.filter(row => row.type === "CENTRAL" && !isHotelCountWarehouse(row));
  const central = candidates.length === 1 ? candidates[0] : null;
  const hotels = active.filter(isHotelCountWarehouse);
  const hotel = hotels.length === 1 ? hotels[0] : null;
  return { central, hotel, options: [ ...(central ? [{ id: central.id, name: "Merkez Depo" }] : []), { id: hotel?.id ?? HOTEL_COUNT_WAREHOUSE, name: "Otel Depo" } ] };
}
