import { prisma } from "@/lib/db";
import { handle, readJson } from "@/lib/api";
import { createAccount, listAccounts, type CreateAccountInput } from "@/lib/accounts";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(() => listAccounts(prisma));
}

export async function POST(req: Request) {
  return handle(async () => createAccount(prisma, await readJson<CreateAccountInput>(req)));
}
