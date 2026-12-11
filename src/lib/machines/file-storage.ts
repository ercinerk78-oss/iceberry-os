import type { StorageService } from "@/lib/storage/types";
import { validatedPrivateBlobUrl } from "@/lib/storage/blob-url";
import { validateMachineFile } from "./file-domain";
export type MachineFileMetadata = Awaited<ReturnType<typeof validateMachineFile>> & { filePath: string };

export async function storeMachineFileBatch(files: File[], privateStore: string | undefined, storage: StorageService,
  commit: (saved: MachineFileMetadata[]) => Promise<void>, cleanupError: (error: unknown) => void) {
  const validated = await Promise.all(files.map(validateMachineFile));
  const saved: MachineFileMetadata[] = [];
  try {
    for (let index = 0; index < files.length; index++) {
      const file = await storage.save(files[index]);
      saved.push({ ...validated[index], filePath: file.filePath });
      if (privateStore) validatedPrivateBlobUrl(file.filePath, privateStore);
    }
    await commit(saved);
  } catch (error) {
    for (const file of saved) { try { await storage.remove(file.filePath); } catch (cleanup) { cleanupError(cleanup); } }
    throw error;
  }
}
