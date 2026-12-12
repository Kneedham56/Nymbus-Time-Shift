import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { InputError } from "@/lib/errors";
import { resetSandbox } from "@/lib/sessions";

// [Prototype] No authentication: anyone who can reach the server can reset it.
export function POST() {
  return handle(async () => {
    const s = await prisma.sandboxState.findUnique({ where: { id: 1 } });
    if (s?.timeShiftActive) throw new InputError("A time shift is running. If it is stuck, run npm run reset.");
    await resetSandbox(prisma);
    return { ok: true };
  });
}
