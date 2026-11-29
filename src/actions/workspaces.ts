"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canCreateWorkspace } from "@/lib/entitlements";
import { logAudit } from "@/lib/audit";
import { SESSION_COOKIE } from "@/lib/auth";

export type FormState = { error?: string; success?: string };

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) redirect("/dashboard");

  const membership = await prisma.membership.findFirst({
    where: { userId: session.user.id, tenantId },
  });
  if (!membership) redirect("/dashboard");

  const jar = await cookies();
  await prisma.session.updateMany({
    where: { userId: session.user.id, token: jar.get(SESSION_COOKIE)?.value ?? "" },
    data: { activeTenantId: tenantId },
  });

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function createWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const userId = session.user.id;
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("currency") ?? "Credits").trim() || "Credits";
  if (!name) return { error: "Enter a workspace name." };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { extraWorkspaces: true, memberships: { select: { tenantId: true } } },
  });
  if (!user) return { error: "User not found." };

  const ownedCount = await prisma.membership.count({
    where: { userId, role: "owner" },
  });

  // Plan comes from the user's primary (first) tenant.
  const primaryMembership = await prisma.membership.findFirst({
    where: { userId, role: "owner" },
    orderBy: { createdAt: "asc" },
    include: { tenant: true },
  });
  const plan = primaryMembership?.tenant.plan ?? "basic";

  if (!canCreateWorkspace(plan, ownedCount, user.extraWorkspaces)) {
    return { error: "You've reached your workspace limit. Upgrade your plan or buy more." };
  }

  const tenant = await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.create({
      data: { name, currency, plan: "basic" },
    });
    await tx.membership.create({
      data: { userId, tenantId: t.id, role: "owner" },
    });
    // Seed starter resources/levels from the inviter? For now empty; user can apply a template.
    await logAudit(tx, {
      tenantId: t.id,
      userId,
      action: "workspace.created",
      entity: "tenant",
      entityId: t.id,
      detail: `Created workspace ${name}`,
    });
    return t;
  });

  // Switch active session to the new workspace.
  const jar = await (await import("next/headers")).cookies();
  await prisma.session.updateMany({
    where: { userId, token: jar.get("rl_session")?.value ?? "" },
    data: { activeTenantId: tenant.id },
  });

  revalidatePath("/", "layout");
  return { success: `Created workspace "${name}".` };
}