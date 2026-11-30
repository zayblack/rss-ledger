import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Shell } from "@/components/shell";
import { DisplayModeReporter } from "@/components/display-mode-reporter";
import { unreadCount } from "@/lib/notifications";
import { setNumberFormat } from "@/lib/money-server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const unread = await unreadCount(session.tenant.id, session.user.id);
  setNumberFormat(session.tenant.numberFormat);

  // All workspaces this user belongs to (for the switcher).
  const memberships = await prisma.membership.findMany({
    where: { userId: session.user.id },
    include: { tenant: true },
    orderBy: { createdAt: "asc" },
  });
  const workspaces = memberships.map((m) => ({
    id: m.tenantId,
    name: m.tenant.name,
    role: m.role,
    active: m.tenantId === session.tenant.id,
  }));

  return (
    <Shell
      tenantName={session.tenant.name}
      currency={session.tenant.currency}
      userName={session.user.name}
      userEmail={session.user.email}
      role={session.membership.role}
      theme={session.tenant.theme}
      themeAccent={session.tenant.themeAccent}
      unreadNotifications={unread}
      workspaces={workspaces}
    >
      <DisplayModeReporter />
      {children}
    </Shell>
  );
}
