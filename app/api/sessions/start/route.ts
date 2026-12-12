import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { startSession } from "@/lib/sessions";

export function POST() {
  return handle(async () => {
    await startSession(prisma);
    return { ok: true };
  });
}
