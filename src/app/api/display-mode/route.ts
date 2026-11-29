import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE } from "@/lib/auth";

// Records whether the current session is running as an installed app. Called by
// DisplayModeReporter on every full page load; see `npm run install-share`.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODES = new Set(["browser", "standalone", "minimal-ui", "fullscreen"]);

export async function POST(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { mode?: unknown } | null;
  const mode = body?.mode;

  if (typeof mode !== "string" || !MODES.has(mode)) {
    return NextResponse.json({ error: "Unknown display mode" }, { status: 400 });
  }

  // The OR guard means a normal page load is a no-op: the row is only written
  // when the mode actually changes (e.g. the user installs the app).
  await prisma.session.updateMany({
    where: {
      token,
      expiresAt: { gt: new Date() },
      OR: [{ displayMode: null }, { displayMode: { not: mode } }],
    },
    data: { displayMode: mode },
  });

  // A 204 makes the server close the connection, which Chrome reports as
  // ERR_ABORTED even though the write succeeded. A tiny JSON body keeps the
  // request clean in DevTools and in any error monitoring.
  return NextResponse.json({ mode });
}
