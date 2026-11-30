import Link from "next/link";
import { ArrowLeft, Bell } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  buttonClass,
} from "@/components/ui";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await requireSession();
  const tenantId = session.tenant.id;
  const { page: pageParam } = await searchParams;
  const pageSize = 50;
  const page = Math.max(1, Number(pageParam) || 1);
  const where = { tenantId, OR: [{ userId: session.user.id }, { userId: null }] };

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: pageSize,
      skip: (page - 1) * pageSize,
    }),
    prisma.notification.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const unread = notifications.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Low stock and system alerts for this workspace."
        actions={
          <div className="flex gap-2">
            {unread > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <Button type="submit" variant="secondary" size="sm">
                  Mark All Read
                </Button>
              </form>
            ) : null}
            <Link href="/dashboard" className={buttonClass("ghost", "md")}>
              <ArrowLeft className="size-4" />
              Dashboard
            </Link>
          </div>
        }
      />

      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="size-5" />}
          title="No Notifications"
          description="Low-stock alerts and other events will appear here."
        />
      ) : (
        <Card>
          <div className="divide-y divide-line">
            {notifications.map((n) => (
              <div key={n.id} className="flex items-start gap-3 px-5 py-3">
                <div
                  className={`mt-1 size-2 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{n.title}</p>
                  {n.body ? <p className="text-xs text-muted">{n.body}</p> : null}
                  <p className="mt-1 text-[10px] text-faint">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt ? (
                  <form action={markNotificationReadAction}>
                    <input type="hidden" name="id" value={n.id} />
                    <button type="submit" className="text-xs text-accent hover:underline">
                      Mark Read
                    </button>
                  </form>
                ) : (
                  <Badge tone="neutral">Read</Badge>
                )}
              </div>
            ))}
          </div>
          {total > pageSize ? (
            <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-muted">
              <span>
                Page {page} of {totalPages} · {total} notifications
              </span>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Link
                    href={`/notifications?page=${page - 1}`}
                    className={buttonClass("secondary", "sm")}
                  >
                    Previous
                  </Link>
                ) : null}
                {page < totalPages ? (
                  <Link
                    href={`/notifications?page=${page + 1}`}
                    className={buttonClass("secondary", "sm")}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </Card>
      )}
    </>
  );
}
