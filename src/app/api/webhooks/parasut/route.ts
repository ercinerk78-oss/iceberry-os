import { ParasutInvoiceService } from "@/lib/integrations/parasut/invoice-service";
import type { ParasutInvoicePayload } from "@/lib/integrations/parasut/types";
import { verifyParasutWebhookSignature } from "@/lib/integrations/parasut/webhook-signature";
import { reportError } from "@/lib/error-reporting";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.PARASUT_WEBHOOK_SECRET;
  if (!secret?.trim()) {
    const reference = reportError("PARASUT_WEBHOOK_CONFIGURATION_MISSING", undefined);
    return Response.json({ ok: false, error: "webhook_not_configured", reference }, { status: 503 });
  }
  let bodyRead = false;
  try {
    const raw = await request.text();
    bodyRead = true;
    if (!verifyParasutWebhookSignature(raw, request.headers.get("x-parasut-signature"), secret)) {
      const reference = reportError("PARASUT_WEBHOOK_SIGNATURE_REJECTED", undefined);
      return Response.json({ ok: false, error: "invalid_signature", reference }, { status: 401 });
    }
    const payload = JSON.parse(raw) as { eventId?: string; invoiceId?: string; invoice?: ParasutInvoicePayload; version?: string };
    await new ParasutInvoiceService().handleInvoiceWebhook(payload);
    return Response.json({ ok: true });
  } catch (error) {
    const reference = reportError(bodyRead ? "PARASUT_WEBHOOK_PROCESSING_FAILED" : "PARASUT_WEBHOOK_REQUEST_READ_FAILED", error);
    return Response.json({ ok: false, error: "processing_failed", reference }, { status: bodyRead ? 200 : 500 });
  }
}
