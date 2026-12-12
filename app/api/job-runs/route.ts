import { prisma } from "@/lib/db";
import { handle } from "@/lib/api";
import { listJobRuns } from "@/lib/accounts";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(() => listJobRuns(prisma));
}
