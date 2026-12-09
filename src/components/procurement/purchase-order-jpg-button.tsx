"use client";

import { useState } from "react";
import { ImageDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PurchaseOrderImage } from "@/lib/purchase-order-image";

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (line && ctx.measureText(`${line} ${word}`).width > width) { lines.push(line); line = ""; }
      for (const char of word) {
        if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ""; }
        line += char;
      }
      line += " ";
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export function PurchaseOrderJpgButton({ orderId }: { orderId: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function download() {
    if (pending) return;
    setPending(true); setMessage("");
    try {
      const response = await fetch(`/procurement/orders/${encodeURIComponent(orderId)}/export?format=jpg`, { cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error("Export unavailable");
      const model: PurchaseOrderImage = await response.json();
      const padding = 16;
      const scale = Math.min(2, 16000 / (model.height + padding * 2));
      if (!model.cells || !Number.isFinite(model.width) || !Number.isFinite(model.height) || model.width <= 0 || model.height <= 0 || scale < .75) throw new Error("Image size invalid");
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil((model.width + padding * 2) * scale);
      canvas.height = Math.ceil((model.height + padding * 2) * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.scale(scale, scale); ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale); ctx.translate(padding, padding);
      for (const cell of model.cells) {
        ctx.fillStyle = cell.fill; ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
        if (cell.border) { ctx.strokeStyle = "#d1d8ce"; ctx.lineWidth = .7; ctx.strokeRect(cell.x, cell.y, cell.width, cell.height); }
        ctx.save(); ctx.beginPath(); ctx.rect(cell.x + 2, cell.y + 1, cell.width - 4, cell.height - 2); ctx.clip();
        ctx.font = `${cell.bold ? "bold " : ""}${cell.fontSize}px Calibri, Arial, sans-serif`;
        ctx.fillStyle = "#000000"; ctx.textBaseline = "middle"; ctx.textAlign = cell.align;
        const lines = wrap(ctx, cell.text, cell.width - 10);
        const lineHeight = cell.fontSize * 1.15;
        const start = cell.y + Math.max(lineHeight / 2, (cell.height - lines.length * lineHeight) / 2 + lineHeight / 2);
        const left = cell.align === "center" ? cell.x + cell.width / 2 : cell.align === "right" ? cell.x + cell.width - 5 : cell.x + 5;
        lines.forEach((line, index) => ctx.fillText(line, left, start + index * lineHeight));
        ctx.restore();
      }
      const logo = new Image();
      logo.src = "/purchase-order-logo.png";
      await logo.decode();
      ctx.drawImage(logo, 0, 0, 90, 96);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Image encoding failed")), "image/jpeg", .95));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `${model.orderNumber.replace(/[^a-zA-Z0-9_-]/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { setMessage("JPG oluşturulamadı. Sayfayı yenileyip tekrar deneyin; çok uzun siparişlerde Excel çıktısını kullanın."); }
    finally { setPending(false); }
  }
  return <div><Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void download()}><ImageDown className="size-4" />{pending ? "Hazırlanıyor..." : "JPG Olarak Aktar"}</Button>{message && <p role="alert" className="max-w-64 text-xs text-red-700">{message}</p>}</div>;
}
