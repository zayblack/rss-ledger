// Reports what share of active sessions launch the app from the home screen
// (installed) versus a browser tab. Run it after a few weeks of real use to
// decide whether a Play Store listing is worth it.
//
//   npm run install-share
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const groups = await prisma.session.groupBy({
    by: ["displayMode"],
    where: { expiresAt: { gt: new Date() } },
    _count: { _all: true },
  });

  const total = groups.reduce((sum, group) => sum + group._count._all, 0);

  if (total === 0) {
    console.log("No active sessions. Sign in and load a page, then run this again.");
    return;
  }

  const rows = groups
    .map((group) => ({ mode: group.displayMode ?? "not reported", count: group._count._all }))
    .sort((a, b) => b.count - a.count);

  console.log(`Active sessions: ${total}\n`);
  for (const row of rows) {
    const share = ((row.count / total) * 100).toFixed(1).padStart(5);
    console.log(`  ${row.mode.padEnd(14)} ${String(row.count).padStart(5)}  ${share}%`);
  }

  const installed = rows.find((row) => row.mode === "standalone")?.count ?? 0;
  console.log(`\nInstalled (standalone): ${((installed / total) * 100).toFixed(1)}%`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
