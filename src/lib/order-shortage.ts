import { z } from "zod";

export const shortageLineSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().finite().positive().max(1e9),
  manualShortShipment: z.boolean().default(false),
  manualMissingQuantity: z.number().finite().positive("Eksik miktar sıfırdan büyük olmalıdır.").optional(),
}).refine(line => line.manualMissingQuantity === undefined || (line.manualShortShipment && line.manualMissingQuantity <= line.quantity), {
  message: "Eksik miktar sipariş miktarını aşamaz ve Eksik Sevk işaretli olmalıdır.", path: ["manualMissingQuantity"],
});

export function plannedShipmentQuantity(quantity: number, missing?: number | null) {
  return missing == null ? null : Math.max(0, Math.round((quantity - missing) * 1e9) / 1e9);
}
