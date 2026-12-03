import { after, NextRequest } from "next/server";

import { MetaLeadService, MetaWebhookError } from "@/lib/meta/meta-lead-service";
import { reportError } from "@/lib/error-reporting";
import { verifyMetaSignature } from "@/lib/meta/client";
import { metaConfig } from "@/lib/meta/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const service = new MetaLeadService();

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const verifyToken = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");

  console.log("[Meta Webhook GET]", {
    isSubscribe: mode === "subscribe",
    hasVerifyToken: Boolean(verifyToken),
    hasChallenge: Boolean(challenge),
    env: "META_WEBHOOK_VERIFY_TOKEN",
  });

  try {
    const challenge = service.verifyWebhookChallenge(request.nextUrl.searchParams);

    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook doğrulaması başarısız.";
    const status = error instanceof MetaWebhookError ? error.status : 403;

    await service.logWebhook({ payload: { mode, hasVerifyToken: Boolean(verifyToken), hasChallenge: Boolean(challenge) }, result: "ERROR", error: message });

    return Response.json({ error: message }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    const signature = request.headers.get("x-hub-signature-256");

    if (!metaConfig.appSecret.trim()) {
      const reference = reportError("META_WEBHOOK_CONFIGURATION_MISSING", new Error());
      return Response.json({ error: "webhook_not_configured", reference }, { status: 503 });
    }
    if (!verifyMetaSignature(raw, signature)) {
      const reference = reportError("META_WEBHOOK_SIGNATURE_REJECTED", new Error());
      return Response.json({ error: "invalid_signature", reference }, { status: 401 });
    }

    console.log("[Meta Webhook POST] Request accepted", {
      isJson: request.headers.get("content-type")?.includes("application/json") === true,
      hasSignature: Boolean(signature),
      payloadBytes: Buffer.byteLength(raw, "utf8"),
    });

    after(async () => {
      try {
        const result = await service.processWebhook(raw, signature);

        console.log("[Meta Webhook POST] Background processing completed", result);
      } catch (error) {
        reportError("META_WEBHOOK_BACKGROUND_FAILED", error);
      }
    });

    return Response.json({ received: true, queued: true });
  } catch (error) {
    const reference = reportError("META_WEBHOOK_REQUEST_READ_FAILED", error);
    return Response.json({ received: true, queued: false, error: "Webhook okunamadı.", reference });
  }
}
