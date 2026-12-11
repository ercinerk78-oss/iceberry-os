import { createHash } from "node:crypto";
import { MachineError } from "./domain";

export const machineFileLimit = 10 * 1024 * 1024;
export async function validateMachineFile(file: File) {
  if (!file.size || file.size > machineFileLimit) throw new MachineError("Dosya boş olamaz ve 10 MB sınırını aşamaz.");
  const data = Buffer.from(await file.arrayBuffer());
  let mime = "", extensions: string[] = [];
  if (data.subarray(0, 5).toString() === "%PDF-") { mime = "application/pdf"; extensions = ["pdf"]; }
  else if (data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { mime = "image/png"; extensions = ["png"]; }
  else if (data[0] === 255 && data[1] === 216 && data[2] === 255) { mime = "image/jpeg"; extensions = ["jpg", "jpeg"]; }
  else if (data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP") { mime = "image/webp"; extensions = ["webp"]; }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!mime || !extensions.includes(extension) || (file.type && file.type !== mime)) throw new MachineError("Yalnız içeriği ve uzantısı uyumlu PDF, JPG, PNG veya WebP yükleyin.");
  const originalName = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 180);
  return { originalName, mimeType: mime, size: data.length, sha256: createHash("sha256").update(data).digest("hex") };
}
export function attachmentInScope(attachment: { faultId: string | null; fault: { branchIdAtFault: string | null } | null }, branchIds: string[] | null) {
  // General machine documents remain central-only: they can contain previous hotel information.
  return branchIds === null || !!(attachment.faultId && attachment.fault?.branchIdAtFault && branchIds.includes(attachment.fault.branchIdAtFault));
}
