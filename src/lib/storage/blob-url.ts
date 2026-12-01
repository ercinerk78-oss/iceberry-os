export function blobAccess(value: string): "public" | "private" {
  const url = new URL(value);
  const match = /^[a-z0-9-]+\.(public|private)\.blob\.vercel-storage\.com$/.exec(url.hostname);
  if (url.protocol !== "https:" || !match || url.username || url.password || url.port || url.hash) {
    throw new Error("Geçersiz dosya depolama adresi.");
  }
  return match[1] as "public" | "private";
}

export function validatedBlobUrl(value: string): string {
  if (blobAccess(value) !== "public") throw new Error("Özel dosya için kimlik doğrulama gereklidir.");
  return new URL(value).href;
}

export function privateBlobStoreId(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (!/^store_[a-zA-Z0-9]+$/.test(value)) throw new Error("Özel dosya alanı yapılandırması geçersiz.");
  return value;
}

export function validatedPrivateBlobUrl(value: string, storeId: string | undefined): string {
  const configured = privateBlobStoreId(storeId);
  if (!configured || blobAccess(value) !== "private" || new URL(value).hostname !== `${configured.slice(6).toLowerCase()}.private.blob.vercel-storage.com`) {
    throw new Error("Özel dosya alanı eşleşmiyor.");
  }
  return new URL(value).href;
}
