import { prisma } from "@/lib/db";
import { Sandbox } from "./components/Sandbox";

// Read the sandbox clock on every request instead of at build time.
export const dynamic = "force-dynamic";

export default async function Home() {
  try {
    const state = await prisma.sandboxState.findUnique({ where: { id: 1 } });
    if (!state) {
      return <ErrorPage message="Sandbox state not found. Run npm run reset to seed the database." />;
    }
    return (
      <Sandbox
        initialState={{ currentDate: state.currentDate, sessionActive: state.sessionActive, timeShiftActive: state.timeShiftActive }}
      />
    );
  } catch (e) {
    console.error("Failed to load sandbox state:", e);
    return <ErrorPage message={`Failed to load sandbox state: ${e instanceof Error ? e.message : String(e)}`} />;
  }
}

function ErrorPage({ message }: { message: string }) {
  return (
    <main style={{ fontFamily: "sans-serif", padding: 20 }}>
      <div style={{ color: "red", fontWeight: "bold", marginBottom: 20 }}>SANDBOX ENVIRONMENT – TEST DATA ONLY</div>
      <h1>TimeShift Sandbox</h1>
      <p style={{ color: "red" }}>Error: {message}</p>
    </main>
  );
}
