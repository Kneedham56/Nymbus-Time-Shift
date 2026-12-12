import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { InputError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => {
    const s = await prisma.sandboxState.findUnique({ where: { id: 1 } });
    if (!s) throw new InputError("Sandbox is not seeded. Run npm run reset.");
    return { currentDate: s.currentDate, sessionActive: s.sessionActive, timeShiftActive: s.timeShiftActive };
  });
}
