import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { listTransactions } from "@/lib/accounts";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return handle(() => listTransactions(prisma, number));
}
