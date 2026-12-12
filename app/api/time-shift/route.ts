import { prisma } from "@/lib/db";
import { handle, readJson } from "@/lib/api";
import { JobError, errorMessage } from "@/lib/errors";
import { shiftTo, validateShift } from "@/lib/timeShiftEngine";

export const dynamic = "force-dynamic";

/**
 * Body: { targetDate }. Input errors return 400 JSON. Otherwise the response
 * streams one JSON object per line: progress for each day, then done or error.
 */
export async function POST(req: Request) {
  let targetDate = "";
  const invalid = await handle(async () => {
    const body = await readJson<{ targetDate?: unknown }>(req);
    targetDate = String(body.targetDate ?? "");
    await validateShift(prisma, targetDate);
    return { ok: true };
  });
  if (invalid.status !== 200) return invalid;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await shiftTo(prisma, targetDate, (p) => send(p));
        send({ done: true, ...result });
      } catch (e) {
        if (e instanceof JobError) {
          send({ error: e.message, jobName: e.jobName, date: e.date, accountNumber: e.accountNumber });
        } else {
          send({ error: errorMessage(e) });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
