import { prisma } from "@/lib/db";
import { handle, readJson } from "@/lib/api";
import { moveMoney } from "@/lib/accounts";

export async function POST(req: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return handle(async () => {
    const body = await readJson<{ amount?: unknown }>(req);
    return moveMoney(prisma, number, "WITHDRAWAL", body.amount);
  });
}
