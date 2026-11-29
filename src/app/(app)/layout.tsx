import { requireSession } from "@/lib/auth";
import { Shell } from "@/components/shell";
import { DisplayModeReporter } from "@/components/display-mode-reporter";
import { unreadCount } from "@/lib/notifications";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const unread = await unreadCount(session.tenant.id, session.user.id);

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
    >
      <DisplayModeReporter />
      {children}
    </Shell>
  );
}
