import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { endSession } from "@/lib/sessions";

export function POST() {
  return handle(async () => {
    await endSession(prisma);
    return { ok: true };
  });
}
