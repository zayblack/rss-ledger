import Link from "next/link";
import { CreditCard, Sparkles } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createCheckoutAction } from "@/actions/billing";
import { toNumber } from "@/lib/money";
import {
  entitlementsFor,
  nextPlan,
  planLabel,
  PLAN_LIMITS,
  PLAN_FEATURES,
  FEATURE_LABELS,
} from "@/lib/entitlements";
import { PLAN_PRICES } from "@/lib/billing";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  ProgressBar,
  buttonClass,
} from "@/components/ui";

export const metadata = { title: "Billing" };

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string; canceled?: string; plan?: string }>;
}) {
  const sp = await searchParams;
  const session = await requireSession();
  const tenantId = session.tenant.id;

  const [tenant, account, resourceCount, supplierCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        subscriptionStatus: true,
        subscriptionExpiresAt: true,
        billingProvider: true,
        billingCustomerId: true,
      },
    }),
    prisma.resource.count({ where: { tenantId, archived: false } }),
    prisma.supplier.count({ where: { tenantId, archived: false } }),
  ]);

  if (!tenant || !account) return null;

  const ent = entitlementsFor(session.accountPlan);
  const next = nextPlan(session.accountPlan);
  const displayedStatus =
    session.readOnly && session.subscriptionExpired ? "expired" : account.subscriptionStatus;

  const usage: { label: string; current: number; limit: number }[] = [
    { label: "Resources", current: resourceCount, limit: ent.limits.resources },
    { label: "Suppliers", current: supplierCount, limit: ent.limits.suppliers },
    {
      label: "Sales (This Month)",
      current: tenant.salesThisMonth,
      limit: ent.limits.salesPerMonth,
    },
  ];

  const featureList = Object.entries(PLAN_FEATURES[ent.plan]) as [string, boolean][];

  return (
    <>
      <PageHeader
        title="Billing & Plan"
        description="Your current plan, usage, and upgrade options."
        actions={
          <Link href="/settings" className={buttonClass("ghost", "md")}>
            Back to Settings
          </Link>
        }
      />

      {sp.error ? (
        <Alert tone="danger" className="mb-4">
          {sp.error === "read-only"
            ? "Your subscription has lapsed. Your data is read-only until you renew."
            : sp.error === "checkout-failed"
              ? "Could not start checkout. Please try again."
              : "Something went wrong."}
        </Alert>
      ) : null}
      {sp.canceled ? (
        <Alert tone="warn" className="mb-4">
          Checkout canceled. No changes were made.
        </Alert>
      ) : null}
      {sp.success ? (
        <Alert tone="success" className="mb-4">
          Payment received. Your plan will update shortly.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader
            title="Current Plan"
            subtitle="Controls features and limits for all your workspaces."
            action={<Badge tone="info">{planLabel(session.accountPlan)}</Badge>}
          />
          <CardBody className="space-y-3 pt-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-ink">
                  {planLabel(session.accountPlan)} plan
                </p>
                <p className="text-xs text-muted">
                  Status: <span className="capitalize">{displayedStatus}</span>
                  {account.subscriptionExpiresAt
                    ? ` · renews ${account.subscriptionExpiresAt.toLocaleDateString()}`
                    : ""}
                </p>
              </div>
              {next ? (
                <form action={createCheckoutAction}>
                  <input type="hidden" name="plan" value={next} />
                  <Button type="submit" variant="primary" size="sm">
                    <Sparkles className="size-3.5" /> Upgrade to {planLabel(next)}
                  </Button>
                </form>
              ) : (
                <Badge tone="success">Top Tier</Badge>
              )}
            </div>

            <div className="rounded-lg border border-line bg-canvas/50 p-3">
              <p className="text-[10px] uppercase tracking-wider text-faint">Provider</p>
              <p className="mt-1 text-xs text-muted">
                {account.billingProvider
                  ? `${account.billingProvider} · ${account.billingCustomerId ?? "—"}`
                  : "No billing provider connected yet (Phase 2)."}
              </p>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Usage" subtitle="Against your plan's limits." />
          <CardBody className="space-y-3 pt-3">
            {usage.map((row) => {
              const unlimited = !Number.isFinite(row.limit);
              const pct = unlimited ? 0 : Math.min(100, (row.current / row.limit) * 100);
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">{row.label}</span>
                    <span className="num text-ink">
                      {row.current} / {unlimited ? "∞" : row.limit}
                    </span>
                  </div>
                  {!unlimited ? <ProgressBar value={pct} className="mt-1.5" /> : null}
                </div>
              );
            })}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Features" subtitle="What your plan unlocks." />
        <CardBody className="pt-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {featureList.map(([feature, enabled]) => (
              <div
                key={feature}
                className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs"
              >
                <span className={enabled ? "text-accent" : "text-faint"}>
                  {enabled ? "✓" : "—"}
                </span>
                <span className={enabled ? "text-ink" : "text-muted"}>
                  {FEATURE_LABELS[feature as keyof typeof FEATURE_LABELS] ?? feature}
                </span>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Plans"
          subtitle="Upgrade anytime. Downgrading keeps your data, but new records are limited by the lower plan."
        />
        <CardBody className="pt-3">
          <div className="grid gap-3 md:grid-cols-3">
            {(["basic", "mid", "premium"] as const).map((p) => {
              const limits = PLAN_LIMITS[p];
              const isCurrent = p === session.accountPlan;
              return (
                <div
                  key={p}
                  className={`rounded-lg border p-4 ${
                    isCurrent ? "border-accent/40 bg-accent/[0.04]" : "border-line"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-ink">{planLabel(p)}</p>
                    {isCurrent ? <Badge tone="success">Current</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {p === "basic" ? "Free Forever" : PLAN_PRICES[p].label}
                  </p>
                  <ul className="mt-3 space-y-1 text-[11px] text-muted">
                    <li>
                      {limits.resources === Infinity ? "Unlimited" : limits.resources} resources
                    </li>
                    <li>
                      {limits.suppliers === Infinity ? "Unlimited" : limits.suppliers} suppliers
                    </li>
                    <li>
                      {limits.salesPerMonth === Infinity ? "Unlimited" : limits.salesPerMonth}{" "}
                      sales/mo
                    </li>
                  </ul>
                  {!isCurrent && p !== "basic" ? (
                    <form action={createCheckoutAction} className="mt-3">
                      <input type="hidden" name="plan" value={p} />
                      <Button type="submit" variant="secondary" size="sm" className="w-full">
                        <CreditCard className="size-3.5" /> Choose {planLabel(p)}
                      </Button>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>
    </>
  );
}
