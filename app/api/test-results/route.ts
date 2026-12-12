import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { InputError } from "@/lib/errors";
import { checkResults } from "@/lib/resultsChecker";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => {
    const s = await prisma.sandboxState.findUnique({ where: { id: 1 } });
    if (!s) throw new InputError("Sandbox is not seeded. Run npm run reset.");
    // Only the user's own deposits and withdrawals feed the checker, never job output.
    const moves = await prisma.transaction.findMany({
      where: { transactionType: { in: ["DEPOSIT", "WITHDRAWAL"] } },
      include: { account: { select: { accountNumber: true } } },
    });
    return {
      currentDate: s.currentDate,
      cases: checkResults(
        s.currentDate,
        await prisma.account.findMany(),
        moves.map((m) => ({ accountNumber: m.account.accountNumber, date: m.transactionDate, amountMicro: m.amountMicroDollars }))
      ),
    };
  });
}
