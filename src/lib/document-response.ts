const inlineTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);

export function documentResponseHeaders(fileName: string, mimeType: string, size: number, download: boolean): Headers {
  const type = inlineTypes.has(mimeType) ? mimeType : "application/octet-stream";
  const disposition = download || !inlineTypes.has(mimeType) ? "attachment" : "inline";
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\;]/g, "_") || "document";
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Headers({
    "Content-Type": type,
    "Content-Length": String(size),
    "Content-Disposition": `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
    "Referrer-Policy": "no-referrer",
  });
}
