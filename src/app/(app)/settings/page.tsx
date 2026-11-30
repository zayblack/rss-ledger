import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { switchWorkspaceAction } from "@/actions/workspaces";
import { prisma } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { Alert, Card, CardBody, CardHeader, PageHeader, buttonClass } from "@/components/ui";
import { canCreateWorkspace, workspaceLimit } from "@/lib/entitlements";
import {
  LevelsEditor,
  BackupRestoreForm,
  PasswordForm,
  ResetWorkspaceForm,
  ResourceForm,
  TemplatePicker,
  ThemeForm,
  WorkspaceForm,
  WorkspaceCreateForm,
} from "./forms";

export const metadata = { title: "Settings" };

const TABS = [
  { id: "general", label: "General" },
  { id: "templates", label: "Templates" },
  { id: "workspaces", label: "Workspaces" },
  { id: "catalog", label: "Catalog" },
  { id: "data", label: "Data" },
  { id: "security", label: "Security" },
  { id: "danger", label: "Danger zone" },
];

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireSession();
  const tenantId = session.tenant.id;
  const sp = await searchParams;
  const tab = TABS.some((t) => t.id === sp?.tab) ? (sp?.tab as string) : "general";

  const [resources, levels, memberships] = await Promise.all([
    prisma.resource.findMany({
      where: { tenantId, archived: false },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.tradingPostLevel.findMany({ where: { tenantId }, orderBy: { level: "asc" } }),
    prisma.membership.findMany({
      where: { userId: session.user.id, role: "owner" },
      include: { tenant: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const ownedCount = memberships.length;
  const primaryPlan = memberships[0]?.tenant.plan ?? session.tenant.plan;
  const extra = (await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { extraWorkspaces: true },
  }))?.extraWorkspaces ?? 0;
  const limit = workspaceLimit(primaryPlan, extra);
  const canCreate = canCreateWorkspace(primaryPlan, ownedCount, extra);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Configure the ledger to match your game and your deals."
        actions={
          <Link href="/settings/billing" className={buttonClass("secondary", "md")}>
            Billing & plan
          </Link>
        }
      />

      <nav className="mb-4 flex flex-wrap gap-1 border-b border-line pb-2">
        {TABS.filter((t) => (t.id === "danger" ? session.membership.role === "owner" : true)).map(
          (t) => (
            <Link
              key={t.id}
              href={`/settings?tab=${t.id}`}
              className={
                tab === t.id
                  ? "shrink-0 rounded-md bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent"
                  : "shrink-0 rounded-md px-3 py-1.5 text-xs text-muted hover:bg-surface-2/60 hover:text-ink"
              }
            >
              {t.label}
            </Link>
          ),
        )}
      </nav>

      {tab === "general" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr] lg:items-start">
          <Card>
            <CardHeader title="Workspace" subtitle="Name and currency shown across the app." />
            <CardBody className="pt-3">
              <WorkspaceForm
              name={session.tenant.name}
              currency={session.tenant.currency}
              numberFormat={session.tenant.numberFormat}
            />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="How the money works" subtitle="The rules this ledger applies." />
            <CardBody className="space-y-3 pt-3 text-xs leading-relaxed text-muted">
              <p>
                <span className="text-ink">Gross</span> is the sum of quantity × unit price on the
                sale. <span className="text-ink">Tax</span> is calculated per packed trip from the
                trading post table. <span className="text-ink">Net revenue</span> is gross minus tax.
              </p>
              <p>
                <span className="text-ink">Supplier share</span> is a percentage of the gross sale
                price of the exact units they supplied, frozen at the moment the sale posts. Your{" "}
                <span className="text-ink">profit</span> is net revenue minus supplier shares.
              </p>
              <Alert tone="info">
                Sales consume the oldest supplier lots first (FIFO). Changing a supplier&apos;s share
                never rewrites past statements.
              </Alert>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Appearance" subtitle="Color theme for this workspace." />
            <CardBody className="pt-3">
              <ThemeForm
                plan={session.tenant.plan}
                currentTheme={session.tenant.theme}
                currentAccent={session.tenant.themeAccent}
              />
            </CardBody>
          </Card>
        </div>
      ) : null}

      {tab === "templates" ? (
        <Card>
          <CardHeader title="Workspace templates" subtitle="Starter setups by plan." />
          <CardBody className="pt-3">
            <TemplatePicker plan={session.tenant.plan} />
          </CardBody>
        </Card>
      ) : null}

      {tab === "workspaces" ? (
        <Card>
          <CardHeader
            title="Workspaces"
            subtitle={`${ownedCount} of ${limit} used${extra > 0 ? ` (${extra} purchased)` : ""}.`}
          />
          <CardBody className="space-y-4 pt-3">
            <div className="space-y-2">
              {memberships.map((m) => (
                <div
                  key={m.tenantId}
                  className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-ink">{m.tenant.name}</p>
                    <p className="text-[10px] text-faint">
                      {m.tenant.plan} · {m.role}
                      {m.tenantId === session.tenant.id ? " · active" : ""}
                    </p>
                  </div>
                  {m.tenantId !== session.tenant.id ? (
                    <form action={switchWorkspaceAction}>
                      <input type="hidden" name="tenantId" value={m.tenantId} />
                      <button type="submit" className="text-xs text-accent hover:underline">
                        Switch
                      </button>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>

            {canCreate ? (
              <WorkspaceCreateForm />
            ) : (
              <p className="text-xs text-muted">
                Workspace limit reached. Upgrade your plan or buy more slots on the billing page.
              </p>
            )}
          </CardBody>
        </Card>
      ) : null}

      {tab === "catalog" ? (
        <>
          <div className="mb-3">
            <h2 className="text-sm font-semibold tracking-tight text-ink">Resources</h2>
            <p className="mt-0.5 text-xs text-muted">
              Your resource types, default prices, and low-stock warnings.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {resources.map((resource) => (
              <ResourceForm
                key={resource.id}
                resource={{
                  id: resource.id,
                  name: resource.name,
                  unitLabel: resource.unitLabel,
                  unitPrice: toNumber(resource.unitPrice),
                  lowStockThreshold: toNumber(resource.lowStockThreshold),
                }}
              />
            ))}
          </div>

          <div id="levels" className="mt-8 scroll-mt-24">
            <div className="mb-3">
              <h2 className="text-sm font-semibold tracking-tight text-ink">Trading post levels</h2>
              <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-muted">
                Each level caps the cargo value of one trip and sets how that trip is taxed.
              </p>
            </div>
            <Card>
              <CardBody>
                {levels.length === 0 ? (
                  <Alert tone="warn">No levels configured. Add at least one before planning a sale.</Alert>
                ) : null}
                <LevelsEditor
                  levels={levels.map((level) => ({
                    level: level.level,
                    maxCargoValue: toNumber(level.maxCargoValue),
                    taxRateBps: level.taxRateBps,
                    flatFee: toNumber(level.flatFee),
                    minTax: toNumber(level.minTax),
                  }))}
                />
              </CardBody>
            </Card>
          </div>
        </>
      ) : null}

      {tab === "data" ? (
        <Card>
          <CardHeader title="Backup & restore" subtitle="Export or replace workspace data." />
          <CardBody className="pt-3">
            <BackupRestoreForm />
          </CardBody>
        </Card>
      ) : null}

      {tab === "security" ? (
        <Card>
          <CardHeader
            title="Security"
            subtitle="Change the password for your account. Other sessions will be signed out."
          />
          <CardBody className="pt-3">
            <PasswordForm />
          </CardBody>
        </Card>
      ) : null}

      {tab === "danger" && session.membership.role === "owner" ? (
        <Card>
          <CardHeader title="Danger zone" subtitle="Destructive actions." />
          <CardBody className="pt-3">
            <ResetWorkspaceForm />
          </CardBody>
        </Card>
      ) : null}

      <p className="mt-8 text-[11px] leading-relaxed text-faint">
        Posted sales are immutable. To correct a mistake, void the sale from its detail page —
        stock is restored and supplier credits are reversed automatically.
      </p>
    </>
  );
}