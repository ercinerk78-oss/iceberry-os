import { validMachineCron, sweepMachineAlerts } from "@/lib/machines/alert-service";
import { reportError } from "@/lib/error-reporting";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!validMachineCron(request.headers.get("authorization"))) return new Response("Yetkisiz görev isteği.", { status: 401, headers: { "Cache-Control": "no-store" } });
  try { return Response.json({ ok: true, usersChecked: await sweepMachineAlerts() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { const reference = reportError("MACHINE_ALERT_SWEEP_FAILED", error); return Response.json({ ok: false, reference }, { status: 500 }); }
}
