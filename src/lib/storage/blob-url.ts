export function validatedBlobUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || !/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname) || url.username || url.password || url.port || url.hash) {
    throw new Error("Geçersiz dosya depolama adresi.");
  }
  return url.href;
}
