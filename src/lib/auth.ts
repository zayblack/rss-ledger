import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import {
  activePlan,
  entitlementsFor,
  higherPlan,
  isReadOnly,
  workspaceAccess,
  type Plan,
} from "./entitlements";

export const SESSION_COOKIE = "rl_session";
const SESSION_DAYS = 30;

export type SessionContext = {
  user: { id: string; email: string; name: string };
  /** Effective tier for this session: own account or workspace owner's, whichever is higher. */
  plan: Plan;
  /** The user's own account tier — governs workspace creation and billing. */
  accountPlan: Plan;
  /** True when a paid subscription has lapsed: data is readable but not writable. */
  readOnly: boolean;
  /** True when the account's subscription expiry date has passed. */
  subscriptionExpired: boolean;
  /** Owned workspaces beyond the account limit; they cannot be activated. */
  lockedTenantIds: string[];
  tenant: {
    id: string;
    name: string;
    currency: string;
    theme: string;
    themeAccent: string | null;
    numberFormat: string;
    perSalePayments: boolean;
  };
  membership: { id: string; role: string };
  sessionId: string;
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  // Drop expired sessions for this user so stale rows don't accumulate.
  await prisma.session.deleteMany({
    where: { userId, expiresAt: { lt: new Date() } },
  });

  await prisma.session.create({ data: { token, userId, expiresAt } });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { token } });
  }
  jar.delete(SESSION_COOKIE);
}

export const getSession = cache(async (): Promise<SessionContext | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: {
      user: {
        include: {
          memberships: {
            include: { tenant: true },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  // Resolve the active workspace for this session.
  const memberships = session.user.memberships;
  if (memberships.length === 0) return null;

  const rawPlan = session.user.plan;
  const expiresAt = session.user.subscriptionExpiresAt;
  // A lapsed paid plan keeps its tier but becomes read-only until renewal.
  const accountPlan = entitlementsFor(rawPlan).plan;
  const readOnly = isReadOnly(rawPlan, session.user.subscriptionStatus, expiresAt);
  const subscriptionExpired = Boolean(expiresAt && expiresAt.getTime() < Date.now());
  const access = workspaceAccess(memberships, accountPlan, session.user.extraWorkspaces);

  const activeId = session.activeTenantId;
  let membership =
    (activeId ? memberships.find((m) => m.tenantId === activeId) : null) ?? memberships[0];
  if (access.lockedTenantIds.includes(membership.tenantId)) {
    const fallback =
      memberships.find((m) => m.role === "owner" && access.allowedTenantIds.includes(m.tenantId)) ??
      membership;
    if (fallback.tenantId !== membership.tenantId) {
      // Persist the fallback so the session never keeps pointing at a locked
      // workspace (which would otherwise need a manual switch after upgrading).
      await prisma.session
        .update({
          where: { id: session.id },
          data: { activeTenantId: fallback.tenantId },
        })
        .catch(() => undefined);
      membership = fallback;
    }
  }

  // A collaborator in someone else's workspace keeps that workspace's tier.
  // Their own workspaces always resolve to their own account plan.
  let plan = accountPlan;
  if (membership.role !== "owner") {
    const owner = await prisma.membership.findFirst({
      where: { tenantId: membership.tenantId, role: "owner" },
      select: { user: { select: { plan: true, subscriptionExpiresAt: true } } },
    });
    if (owner) {
      plan = higherPlan(accountPlan, activePlan(owner.user.plan, owner.user.subscriptionExpiresAt));
    }
  }

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
    plan,
    accountPlan,
    readOnly,
    subscriptionExpired,
    lockedTenantIds: access.lockedTenantIds,
    tenant: {
      id: membership.tenant.id,
      name: membership.tenant.name,
      currency: membership.tenant.currency,
      theme: membership.tenant.theme,
      themeAccent: membership.tenant.themeAccent,
      numberFormat: membership.tenant.numberFormat,
      perSalePayments: membership.tenant.perSalePayments,
    },
    membership: { id: membership.id, role: membership.role },
    sessionId: session.id,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireOwner(): Promise<SessionContext> {
  const session = await requireSession();
  if (session.membership.role !== "owner") redirect("/dashboard");
  return session;
}

export async function requireManager(): Promise<SessionContext> {
  const session = await requireSession();
  if (session.membership.role !== "owner" && session.membership.role !== "manager") {
    redirect("/dashboard");
  }
  return session;
}

/** Call at the start of every mutation: lapsed subscriptions are read-only. */
export function assertWritable(session: SessionContext): void {
  if (session.readOnly) redirect("/settings/billing?error=read-only");
}
