import { after, NextRequest } from "next/server";

import { MetaLeadService, MetaWebhookError } from "@/lib/meta/meta-lead-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const service = new MetaLeadService();

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const verifyToken = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");

  console.log("[Meta Webhook GET]", {
    "hub.mode": mode,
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

    console.log("[Meta Webhook POST] Request accepted", {
      contentLength: request.headers.get("content-length"),
      contentType: request.headers.get("content-type"),
      hasSignature: Boolean(signature),
      payloadBytes: Buffer.byteLength(raw, "utf8"),
    });

    after(async () => {
      try {
        const result = await service.processWebhook(raw, signature);

        console.log("[Meta Webhook POST] Background processing completed", result);
      } catch (error) {
        console.error("[Meta Webhook POST] Background processing failed", {
          message: error instanceof Error ? error.message : "Meta webhook işlenemedi.",
          stack: error instanceof Error ? error.stack : undefined,
          payloadBytes: Buffer.byteLength(raw, "utf8"),
        });
      }
    });

    return Response.json({ received: true, queued: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Meta webhook işlenemedi.";

    console.error("[Meta Webhook POST] Request read failed", {
      message,
      stack: error instanceof Error ? error.stack : undefined,
    });

    return Response.json({ received: true, queued: false, error: message });
  }
}
