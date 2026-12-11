"use server";
import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createMachines, changeMachine, machineContext } from "@/lib/machines/service";
import { MachineError } from "@/lib/machines/domain";
import { reportError } from "@/lib/error-reporting";
import { createMachineFault, updateMachineFault, saveMachineFaultCategory } from "@/lib/machines/fault-service";
import { ZodError } from "zod";
import { uploadMachineAttachments } from "@/lib/machines/file-service";
import { refreshMachineAlertsForUser, sweepMachineAlerts, updateMachineAlertConfig } from "@/lib/machines/alert-service";

async function refreshAlertsAfterMutation() {
  try { await sweepMachineAlerts(); return ""; }
  catch (error) { const reference = reportError("MACHINE_ALERT_REFRESH_FAILED", error); return ` Bildirimler yenilenemedi; görev tekrar deneyecek. Referans: ${reference}`; }
}

export async function machineFileAction(form: FormData) {
  try { await uploadMachineAttachments(form); revalidatePath("/warehouse/machines"); return { ok: true, message: "Fotoğraf / belgeler güvenli şekilde kaydedildi." }; }
  catch (error) { if (error instanceof MachineError) return { ok: false, message: error.message }; const ref = reportError("MACHINE_ATTACHMENT_UPLOAD_FAILED", error); return { ok: false, message: `Dosyalar kaydedilemedi. Referans: ${ref}` }; }
}
export async function machineAlertAction(raw: unknown) {
  try { await updateMachineAlertConfig(raw); const warning = await refreshAlertsAfterMutation(); revalidatePath("/warehouse/machines"); return { ok: true, message: `Bildirim eşikleri kaydedildi.${warning}` }; }
  catch (error) { if (error instanceof MachineError || error instanceof ZodError) return { ok: false, message: error.message }; const ref = reportError("MACHINE_ALERT_CONFIG_FAILED", error); return { ok: false, message: `Ayarlar kaydedilemedi. Referans: ${ref}` }; }
}
export async function readMachineAlert(id: string) {
  const { user } = await machineContext();
  if (id.length > 100) return;
  await prisma.notification.updateMany({ where: { id, userId: user.id, type: "MACHINE_ALERT", status: "UNREAD" }, data: { status: "READ", readAt: new Date() } });
  revalidatePath("/warehouse/machines");
}
export async function refreshMyMachineAlerts() {
  const { user } = await machineContext();
  await refreshMachineAlertsForUser(user);
  revalidatePath("/warehouse/machines");
}

export async function saveMachineServiceRecord(raw: unknown, operation: "create" | "update" | "category") {
  try {
    if (operation === "create") await createMachineFault(raw);
    else if (operation === "update") await updateMachineFault(raw);
    else if (operation === "category") await saveMachineFaultCategory(raw);
    else throw new MachineError("Geçersiz işlem.");
    const warning = await refreshAlertsAfterMutation();
    revalidatePath("/warehouse/machines");
    return { ok: true, message: `Arıza / bakım işlemi kaydedildi.${warning}` };
  } catch (error) {
    if (error instanceof MachineError) return { ok: false, message: error.message };
    if (error instanceof ZodError) return { ok: false, message: error.issues[0]?.message ?? "Alanları kontrol edin." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: false, message: "Bu kategori zaten kayıtlı." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return { ok: false, message: "Kayıt eş zamanlı değişti. Sayfayı yenileyip tekrar deneyin." };
    const reference = reportError("MACHINE_SERVICE_ACTION_FAILED", error);
    return { ok: false, message: `İşlem kaydedilemedi. Oturumunuzu kontrol edin. Referans: ${reference}` };
  }
}

export async function saveMachine(raw: unknown, create: boolean) {
  try {
    if (create) await createMachines(raw); else await changeMachine(raw);
    const warning = await refreshAlertsAfterMutation();
    revalidatePath("/warehouse/machines");
    return { ok: true, message: `Makine işlemi kaydedildi. Ürün stokları ve faturalar değiştirilmedi.${warning}` };
  } catch (error) {
    if (error instanceof MachineError) return { ok: false, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: false, message: "Makine kodu, seri numarası veya açık transfer zaten kayıtlı. Bilgileri kontrol edin." };
    const reference = reportError("MACHINE_ACTION_FAILED", error);
    return { ok: false, message: `İşlem yapılamadı. Bilgileri ve oturumunuzu kontrol edin, sayfayı yenileyin. Referans: ${reference}` };
  }
}

export async function previewMachineImport(form: FormData): Promise<{ rows?: Record<string, string>[]; message: string }> {
  await machineContext(true);
  try {
    const file = form.get("file");
    if (!(file instanceof File) || file.size > 2 * 1024 * 1024 || !/\.(csv|xlsx)$/i.test(file.name)) return { message: "En fazla 2 MB CSV veya XLSX seçin." };
    const book = new ExcelJS.Workbook();
    if (/\.xlsx$/i.test(file.name)) await book.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as Parameters<typeof book.xlsx.load>[0]);
    else await book.csv.read(Readable.from([Buffer.from(await file.arrayBuffer())]));
    const sheet = book.worksheets[0];
    if (!sheet || sheet.rowCount > 101) return { message: "Bir dosyada en fazla 100 makine olabilir." };
    const headers: Record<string, string> = { "Makine Kodu": "assetCode", "Makine Adı": "name", "Marka": "brand", "Model": "model", "Seri Numarası": "serialNumber", "Konum Türü": "locationType", "Konum ID": "locationId", "Konum Adı": "locationLabel", "Adres": "locationAddress", "Teknik Durum": "technicalStatus", "Açıklama": "notes" };
    const columns = new Map<number, string>();
    sheet.getRow(1).eachCell((cell, col) => { const key = headers[String(cell.value ?? "").trim()]; if (key) columns.set(col, key); });
    if (!["name", "brand", "model"].every(key => [...columns.values()].includes(key))) return { message: "Makine Adı, Marka ve Model sütunları gerekli." };
    const rows: Record<string, string>[] = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      const item: Record<string, string> = {};
      for (const [col, key] of columns) {
        const value = row.getCell(col).value;
        if (value !== null && typeof value !== "number" && typeof value !== "string") throw new MachineError("Formül veya nesne içeren hücreler alınamaz.");
        item[key] = String(value ?? "").trim();
      }
      rows.push(item);
    });
    return { rows, message: "Önizlemedeki alanları düzeltin ve konumları seçin. Onaydan önce kayıt oluşturulmaz." };
  } catch (error) {
    reportError("MACHINE_IMPORT_PREVIEW_FAILED", error);
    return { message: "Dosya okunamadı. Sütunları ve dosya biçimini kontrol edin." };
  }
}
