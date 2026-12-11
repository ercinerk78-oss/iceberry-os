import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { privateBlobStoreId } from "@/lib/storage/blob-url";
import { reportError } from "@/lib/error-reporting";
import { machineContext } from "./service";
import { MachineError } from "./domain";
import { storeMachineFileBatch } from "./file-storage";

export function requirePrivateMachineStorage() {
  const remote = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || process.env.BLOB_PRIVATE_STORE_ID);
  const privateStore = privateBlobStoreId(process.env.BLOB_PRIVATE_STORE_ID);
  if ((remote || process.env.VERCEL_ENV === "production") && !privateStore) throw new MachineError("Makine ekleri için özel dosya deposu yapılandırılmalı. Herkese açık yükleme yapılmadı.");
  return privateStore;
}
export async function uploadMachineAttachments(form: FormData) {
  const { user } = await machineContext(true);
  const machineId = String(form.get("machineId") ?? "");
  const faultId = String(form.get("faultId") ?? "") || null;
  const machine = await prisma.machineAsset.findUnique({ where: { id: machineId } });
  if (!machine || machine.technicalStatus === "RETIRED") throw new MachineError("Geçerli, aktif bir makine seçin.");
  if (faultId && !(await prisma.machineFault.findFirst({ where: { id: faultId, machineId } }))) throw new MachineError("Arıza / bakım bu makineye ait değil.");
  const files = form.getAll("files");
  if (!files.length || files.length > 5 || files.some(file => !(file instanceof File))) throw new MachineError("Bir işlemde 1–5 dosya seçin.");
  const typed = files as File[];
  if (typed.reduce((total, file) => total + file.size, 0) > 20 * 1024 * 1024) throw new MachineError("Toplam dosya boyutu 20 MB sınırını aşamaz.");
  const privateStore = requirePrivateMachineStorage();
  await storeMachineFileBatch(typed, privateStore, storage, async saved => {
    await prisma.$transaction(async db => {
      await db.$queryRaw`SELECT "id" FROM "MachineAsset" WHERE "id" = ${machineId} FOR UPDATE`;
      const fresh = await db.machineAsset.findUnique({ where: { id: machineId } });
      if (!fresh || fresh.technicalStatus === "RETIRED") throw new MachineError("Makine değişti. Sayfayı yenileyin.");
      if (faultId && !(await db.machineFault.findFirst({ where: { id: faultId, machineId } }))) throw new MachineError("Arıza / bakım kaydı geçersiz.");
      await db.machineAttachment.createMany({ data: saved.map(file => ({ ...file, machineId, faultId, uploadedById: user.id })) });
      await db.machineActivityLog.create({ data: { machineId, actorId: user.id, action: "ATTACHMENTS_ADDED", reason: `${saved.length} fotoğraf / belge eklendi.`, newValue: { faultId, files: saved.map(file => file.originalName) } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  }, cleanup => { reportError("MACHINE_ATTACHMENT_CLEANUP_FAILED", cleanup); });
}
