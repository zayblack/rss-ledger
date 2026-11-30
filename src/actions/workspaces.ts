"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { assertWritable, requireSession } from "@/lib/auth";
import { canCreateWorkspace } from "@/lib/entitlements";
import { logAudit } from "@/lib/audit";

export type FormState = { error?: string; success?: string };

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) redirect("/dashboard");
  if (session.lockedTenantIds.includes(tenantId)) {
    redirect("/settings?tab=workspaces&error=workspace-locked");
  }

  const membership = await prisma.membership.findFirst({
    where: { userId: session.user.id, tenantId },
  });
  if (!membership) redirect("/dashboard");

  await prisma.session.update({
    where: { id: session.sessionId },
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
  assertWritable(session);
  const userId = session.user.id;
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("currency") ?? "Credits").trim() || "Credits";
  if (!name) return { error: "Enter a workspace name." };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { extraWorkspaces: true },
  });
  if (!user) return { error: "User not found." };

  const ownedCount = await prisma.membership.count({
    where: { userId, role: "owner" },
  });

  // The plan is account-level, so every workspace inherits the same tier.
  if (!canCreateWorkspace(session.accountPlan, ownedCount, user.extraWorkspaces)) {
    return { error: "You've reached your workspace limit. Upgrade your plan or buy more." };
  }

  const tenant = await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.create({
      data: { name, currency },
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

export async function deleteWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  assertWritable(session);
  const tenantId = String(formData.get("tenantId") ?? "");
  if (String(formData.get("confirm") ?? "").trim() !== "DELETE") {
    return { error: "Type DELETE to confirm." };
  }

  const userId = session.user.id;
  const owned = await prisma.membership.count({ where: { userId, role: "owner" } });
  const target = await prisma.membership.findFirst({
    where: { userId, tenantId, role: "owner" },
  });
  if (!target) return { error: "You don't own that workspace." };
  if (owned <= 1) return { error: "You cannot delete your last workspace." };

  const survivors = await prisma.membership.findMany({
    where: { userId, role: "owner", tenantId: { not: tenantId } },
    orderBy: { createdAt: "asc" },
    select: { tenantId: true },
  });
  const nextTenantId = survivors[0]?.tenantId ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: { activeTenantId: tenantId },
      data: { activeTenantId: nextTenantId },
    });
    await tx.billingEvent.updateMany({
      where: { tenantId },
      data: { tenantId: null },
    });
    if (nextTenantId) {
      await logAudit(tx, {
        tenantId: nextTenantId,
        userId,
        action: "workspace.deleted",
        entity: "tenant",
        entityId: tenantId,
        detail: `Deleted workspace ${tenantId}.`,
      });
    }
    await tx.tenant.delete({ where: { id: tenantId } });
  });

  revalidatePath("/", "layout");
  return { success: "Workspace deleted." };
}
