"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hashPassword, requireSession, requireManager, requireOwner, verifyPassword } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { parseAmountInput, parsePercentInput } from "@/lib/money";
import { themeTierOk } from "@/lib/themes";
import { templateById, templatesForPlan } from "@/lib/templates";

export type FormState = { error?: string; success?: string };

export async function updateWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("currency") ?? "").trim();
  const numberFormatRaw = String(formData.get("numberFormat") ?? "").trim();
  const numberFormat = numberFormatRaw === "compact" ? "compact" : "full";

  if (name.length < 2) return { error: "Workspace name is too short." };
  if (currency.length < 1 || currency.length > 20) return { error: "Enter a currency label." };

  await prisma.tenant.update({
    where: { id: session.tenant.id },
    data: { name, currency, numberFormat },
  });

  revalidatePath("/");
  revalidatePath("/settings");
  return { success: "Workspace updated." };
}

export async function changePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  if (!current) return { error: "Enter your current password." };
  if (next.length < 8) return { error: "New password must be at least 8 characters." };
  if (next.length > 200) return { error: "New password is too long." };
  if (next !== confirm) return { error: "New passwords do not match." };
  if (next === current) return { error: "Choose a password different from your current one." };

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });
  if (!user) return { error: "Account not found." };
  if (!(await verifyPassword(current, user.passwordHash))) {
    return { error: "Current password is incorrect." };
  }

  const passwordHash = await hashPassword(next);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: { passwordHash },
    });
    await tx.session.deleteMany({
      where: { userId: session.user.id, NOT: { id: session.sessionId } },
    });
    await logAudit(tx, {
      tenantId: session.tenant.id,
      userId: session.user.id,
      action: "password.changed",
      entity: "user",
      entityId: session.user.id,
    });
  });

  revalidatePath("/settings");
  return { success: "Password updated. Other sessions have been signed out." };
}

export async function updateResourceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const tenantId = session.tenant.id;
  const id = String(formData.get("id") ?? "");

  const name = String(formData.get("name") ?? "").trim();
  const unitLabel = String(formData.get("unitLabel") ?? "").trim() || "units";
  const unitPrice = parseAmountInput(formData.get("unitPrice"));
  const threshold = parseAmountInput(formData.get("lowStockThreshold"));

  if (!id) return { error: "Missing resource." };
  if (name.length < 1) return { error: "Enter a resource name." };
  if (unitPrice === null) return { error: "Unit price must be a whole number." };
  if (threshold === null) return { error: "Low-stock threshold must be a whole number." };

  const resource = await prisma.resource.findFirst({ where: { id, tenantId } });
  if (!resource) return { error: "Resource not found." };

  const clash = await prisma.resource.findFirst({
    where: { tenantId, name, NOT: { id } },
  });
  if (clash) return { error: "Another resource already uses that name." };

  await prisma.resource.update({
    where: { id },
    data: { name, unitLabel, unitPrice, lowStockThreshold: threshold },
  });

  revalidatePath("/");
  revalidatePath("/inventory");
  revalidatePath("/settings");
  return { success: `${name} updated.` };
}

type LevelRow = {
  level: number;
  maxCargoValue: number;
  taxRateBps: number;
  flatFee: number;
  minTax: number;
};

export async function saveLevelsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const tenantId = session.tenant.id;
  const raw = String(formData.get("rows") ?? "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "Could not read the trading post table." };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { error: "Add at least one trading post level." };
  }
  if (parsed.length > 200) {
    return { error: "That is too many levels." };
  }

  const rows: LevelRow[] = [];
  const seen = new Set<number>();

  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null) {
      return { error: "One of the rows is invalid." };
    }
    const row = entry as Record<string, unknown>;
    const level = Number(row.level);
    const maxCargoValue = Number(row.maxCargoValue);
    const taxRateBps = Number(row.taxRateBps);
    const flatFee = Number(row.flatFee ?? 0);
    const minTax = Number(row.minTax ?? 0);

    if (!Number.isInteger(level) || level < 1 || level > 999) {
      return { error: "Level numbers must be whole numbers between 1 and 999." };
    }
    if (seen.has(level)) return { error: `Level ${level} appears more than once.` };
    seen.add(level);

    if (!Number.isSafeInteger(maxCargoValue) || maxCargoValue <= 0) {
      return { error: `Level ${level}: maximum cargo value must be a positive whole number.` };
    }
    if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 10_000) {
      return { error: `Level ${level}: tax rate must be between 0% and 100%.` };
    }
    if (!Number.isSafeInteger(flatFee) || flatFee < 0) {
      return { error: `Level ${level}: flat fee must be zero or more.` };
    }
    if (!Number.isSafeInteger(minTax) || minTax < 0) {
      return { error: `Level ${level}: minimum tax must be zero or more.` };
    }

    rows.push({ level, maxCargoValue, taxRateBps, flatFee, minTax });
  }

  rows.sort((a, b) => a.level - b.level);

  await prisma.$transaction(async (tx) => {
    await tx.tradingPostLevel.deleteMany({ where: { tenantId } });
    await tx.tradingPostLevel.createMany({
      data: rows.map((row) => ({ tenantId, ...row })),
    });
    await logAudit(tx, {
      tenantId,
      userId: session.user.id,
      action: "levels.updated",
      entity: "tradingPostLevel",
      detail: `${rows.length} levels saved`,
    });
  });

  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: `Saved ${rows.length} trading post levels.` };
}

export async function updateThemeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const tenantId = session.tenant.id;
  const theme = String(formData.get("theme") ?? "").trim();
  const customAccent = String(formData.get("customAccent") ?? "").trim() || null;

  const allowedThemes = ["light", "dark", "red", "orange", "yellow", "green", "blue", "indigo", "violet", "custom"];
  if (!allowedThemes.includes(theme)) return { error: "Unknown theme." };

  if (!themeTierOk(session.tenant.plan, theme as any)) {
    return { error: "This theme requires a higher plan." };
  }

  if (theme === "custom") {
    if (session.tenant.plan !== "premium") return { error: "Custom themes require Premium." };
    if (!customAccent || !/^#[0-9a-fA-F]{6}$/.test(customAccent)) {
      return { error: "Enter a valid hex color (e.g. #37d6a0)." };
    }
  }

  await prisma.tenant.update({
    where: { id: tenantId },
    data: { theme, themeAccent: theme === "custom" ? customAccent : null },
  });

  revalidatePath("/");
  revalidatePath("/settings");
  return { success: "Theme updated." };
}

export async function applyTemplateAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const tenantId = session.tenant.id;

  const templateId = String(formData.get("templateId") ?? "").trim();
  const template = templateById(templateId);
  if (!template) return { error: "Unknown template." };

  if (!templatesForPlan(session.tenant.plan).some((t) => t.id === templateId)) {
    return { error: "This template requires a higher plan." };
  }

  const deliveryCount = await prisma.delivery.count({ where: { tenantId } });
  if (deliveryCount > 0) {
    return { error: "Remove existing stock and deliveries before applying a template." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.tradingPostLevel.deleteMany({ where: { tenantId } });
    await tx.resource.deleteMany({ where: { tenantId } });

    for (const r of template.resources) {
      await tx.resource.create({
        data: {
          tenantId,
          name: r.name,
          unitLabel: r.unitLabel,
          unitPrice: r.unitPrice,
          lowStockThreshold: r.lowStockThreshold,
        },
      });
    }
    for (const l of template.levels) {
      await tx.tradingPostLevel.create({
        data: {
          tenantId,
          level: l.level,
          maxCargoValue: l.maxCargoValue,
          taxRateBps: l.taxRateBps,
          flatFee: l.flatFee,
          minTax: l.minTax,
        },
      });
    }

    await tx.tenant.update({
      where: { id: tenantId },
      data: {
        currency: template.currency,
        theme: template.theme,
        themeAccent: null,
        numberFormat: template.numberFormat ?? "full",
        perSalePayments: template.perSalePayments ?? false,
      },
    });

    await logAudit(tx, {
      tenantId,
      userId: session.user.id,
      action: "template.applied",
      entity: "tenant",
      entityId: tenantId,
      detail: `Applied template "${template.name}"`,
    });
  });

  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath("/settings");
  revalidatePath("/inventory");
  return { success: `Applied template "${template.name}".` };
}

export async function resetWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireOwner();
  const tenantId = session.tenant.id;
  const confirm = String(formData.get("confirm") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (confirm !== "RESET") {
    return { error: "Type RESET to confirm." };
  }
  if (!password) {
    return { error: "Enter your password to confirm." };
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Incorrect password." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.lotConsumption.deleteMany({ where: { sale: { tenantId } } });
    await tx.trip.deleteMany({ where: { sale: { tenantId } } });
    await tx.saleLine.deleteMany({ where: { sale: { tenantId } } });
    await tx.sale.deleteMany({ where: { tenantId } });
    await tx.supplierLedgerEntry.deleteMany({ where: { tenantId } });
    await tx.payment.deleteMany({ where: { tenantId } });
    await tx.lot.deleteMany({ where: { tenantId } });
    await tx.delivery.deleteMany({ where: { tenantId } });
    await tx.resource.deleteMany({ where: { tenantId } });
    await tx.tradingPostLevel.deleteMany({ where: { tenantId } });
    await tx.supplier.deleteMany({ where: { tenantId, isSystem: false } });
    await tx.tenant.update({
      where: { id: tenantId },
      data: { salesThisMonth: 0, monthResetAt: null },
    });
    await logAudit(tx, {
      tenantId,
      userId: session.user.id,
      action: "workspace.reset",
      entity: "tenant",
      entityId: tenantId,
      detail: "Workspace data reset.",
    });
  });

  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath("/settings");
  revalidatePath("/inventory");
  revalidatePath("/suppliers");
  revalidatePath("/sales");
  return { success: "Workspace reset." };
}

export async function importBackupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireOwner();
  const tenantId = session.tenant.id;
  const confirm = String(formData.get("confirm") ?? "").trim();
  const file = formData.get("file");
  if (confirm !== "RESTORE") return { error: "Type RESTORE to confirm." };
  if (!file || !(file instanceof File)) return { error: "Choose a backup file." };

  let backup: any;
  try {
    const text = await file.text();
    backup = JSON.parse(text);
  } catch {
    return { error: "Invalid JSON file." };
  }
  if (!backup || backup.version !== 1) return { error: "Unsupported backup version." };

  try {
    await prisma.$transaction(async (tx) => {
      // Clear existing data.
      await tx.lotConsumption.deleteMany({ where: { sale: { tenantId } } });
      await tx.trip.deleteMany({ where: { sale: { tenantId } } });
      await tx.saleLine.deleteMany({ where: { sale: { tenantId } } });
      await tx.sale.deleteMany({ where: { tenantId } });
      await tx.supplierLedgerEntry.deleteMany({ where: { tenantId } });
      await tx.payment.deleteMany({ where: { tenantId } });
      await tx.lot.deleteMany({ where: { tenantId } });
      await tx.delivery.deleteMany({ where: { tenantId } });
      await tx.resource.deleteMany({ where: { tenantId } });
      await tx.tradingPostLevel.deleteMany({ where: { tenantId } });
      await tx.supplier.deleteMany({ where: { tenantId, isSystem: false } });

      // Restore resources & levels.
      for (const r of backup.resources ?? []) {
        await tx.resource.create({
          data: {
            tenantId,
            name: r.name,
            unitLabel: r.unitLabel,
            unitPrice: BigInt(r.unitPrice ?? 0),
            lowStockThreshold: BigInt(r.lowStockThreshold ?? 0),
            archived: Boolean(r.archived),
          },
        });
      }
      for (const l of backup.levels ?? []) {
        await tx.tradingPostLevel.create({
          data: {
            tenantId,
            level: l.level,
            maxCargoValue: BigInt(l.maxCargoValue ?? 0),
            taxRateBps: l.taxRateBps ?? 0,
            flatFee: BigInt(l.flatFee ?? 0),
            minTax: BigInt(l.minTax ?? 0),
          },
        });
      }
      // Suppliers.
      const supplierIdMap = new Map<string, string>();
      for (const s of backup.suppliers ?? []) {
        const created = await tx.supplier.create({
          data: {
            tenantId,
            name: s.name,
            shareBps: s.shareBps ?? 0,
            shareBasis: s.shareBasis ?? "gross",
            contact: s.contact ?? null,
            notes: s.notes ?? null,
            archived: Boolean(s.archived),
            isSystem: Boolean(s.isSystem),
          },
        });
        supplierIdMap.set(s.id, created.id);
      }
      // Deliveries + lots.
      const deliveryIdMap = new Map<string, string>();
      const lotIdMap = new Map<string, string>();
      for (const d of backup.deliveries ?? []) {
        const created = await tx.delivery.create({
          data: {
            tenantId,
            supplierId: supplierIdMap.get(d.supplierId) ?? d.supplierId,
            resourceId: d.resourceId,
            quantity: BigInt(d.quantity ?? 0),
            unitCost: BigInt(d.unitCost ?? 0),
            receivedAt: new Date(d.receivedAt),
            note: d.note ?? null,
          },
        });
        deliveryIdMap.set(d.id, created.id);
      }
      for (const l of backup.lots ?? []) {
        const created = await tx.lot.create({
          data: {
            tenantId,
            deliveryId: deliveryIdMap.get(l.deliveryId) ?? l.deliveryId,
            supplierId: supplierIdMap.get(l.supplierId) ?? l.supplierId,
            resourceId: l.resourceId,
            quantityReceived: BigInt(l.quantityReceived ?? 0),
            quantityRemaining: BigInt(l.quantityRemaining ?? 0),
            receivedAt: new Date(l.receivedAt),
          },
        });
        lotIdMap.set(l.id, created.id);
      }
      // Sales.
      for (const s of backup.sales ?? []) {
        const sale = await tx.sale.create({
          data: {
            tenantId,
            reference: s.reference,
            customerName: s.customerName,
            soldAt: new Date(s.soldAt),
            notes: s.notes ?? null,
            status: s.status ?? "posted",
            grossTotal: BigInt(s.grossTotal ?? 0),
            taxTotal: BigInt(s.taxTotal ?? 0),
            netTotal: BigInt(s.netTotal ?? 0),
            supplierShareTotal: BigInt(s.supplierShareTotal ?? 0),
            voidedAt: s.voidedAt ? new Date(s.voidedAt) : null,
            voidReason: s.voidReason ?? null,
          },
        });
        for (const ln of s.lines ?? []) {
          await tx.saleLine.create({
            data: {
              saleId: sale.id,
              resourceId: ln.resourceId,
              quantity: BigInt(ln.quantity ?? 0),
              unitPrice: BigInt(ln.unitPrice ?? 0),
              lineTotal: BigInt(ln.lineTotal ?? 0),
            },
          });
        }
        for (const t of s.trips ?? []) {
          await tx.trip.create({
            data: {
              saleId: sale.id,
              seq: t.seq,
              level: t.level,
              capacity: BigInt(t.capacity ?? 0),
              cargoValue: BigInt(t.cargoValue ?? 0),
              tax: BigInt(t.tax ?? 0),
            },
          });
        }
        for (const c of s.consumptions ?? []) {
          await tx.lotConsumption.create({
            data: {
              saleId: sale.id,
              saleLineId: c.saleLineId,
              lotId: lotIdMap.get(c.lotId) ?? c.lotId,
              supplierId: supplierIdMap.get(c.supplierId) ?? c.supplierId,
              quantity: BigInt(c.quantity ?? 0),
              unitPrice: BigInt(c.unitPrice ?? 0),
              shareBps: c.shareBps ?? 0,
              shareAmount: BigInt(c.shareAmount ?? 0),
            },
          });
        }
      }
      // Ledger.
      for (const e of backup.ledger ?? []) {
        await tx.supplierLedgerEntry.create({
          data: {
            tenantId,
            supplierId: supplierIdMap.get(e.supplierId) ?? e.supplierId,
            type: e.type,
            amount: BigInt(e.amount ?? 0),
            refType: e.refType ?? null,
            refId: e.refId ?? null,
            occurredAt: new Date(e.occurredAt),
            note: e.note ?? null,
          },
        });
      }
      // Payments.
      for (const p of backup.payments ?? []) {
        await tx.payment.create({
          data: {
            tenantId,
            supplierId: supplierIdMap.get(p.supplierId) ?? p.supplierId,
            amount: BigInt(p.amount ?? 0),
            method: p.method ?? "cash",
            paidAt: new Date(p.paidAt),
            note: p.note ?? null,
            voidedAt: p.voidedAt ? new Date(p.voidedAt) : null,
          },
        });
      }

      await logAudit(tx, {
        tenantId,
        userId: session.user.id,
        action: "backup.imported",
        entity: "tenant",
        entityId: tenantId,
        detail: "Backup restored.",
      });
    });

    await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        numberFormat: backup.tenant?.numberFormat ?? "full",
        theme: backup.tenant?.theme ?? "dark",
      },
    });

    revalidatePath("/");
    revalidatePath("/dashboard");
    revalidatePath("/settings");
    revalidatePath("/inventory");
    revalidatePath("/suppliers");
    revalidatePath("/sales");
    return { success: "Backup restored." };
  } catch (err: any) {
    return { error: err?.message ?? "Import failed." };
  }
}

export async function loadDemoDataAction(): Promise<void> {
  const session = await requireSession();
  const tenantId = session.tenant.id;

  const supplierCount = await prisma.supplier.count({ where: { tenantId } });
  if (supplierCount > 0) redirect("/inventory");

  const resources = await prisma.resource.findMany({
    where: { tenantId, archived: false },
    orderBy: { sortOrder: "asc" },
  });
  if (resources.length === 0) redirect("/settings");

  const now = new Date();
  const receivedAt = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    const first = await tx.supplier.create({
      data: {
        tenantId,
        name: "Highland Traders",
        shareBps: 3500,
        contact: "highland@example.com",
        notes: "Sample supplier created by demo data.",
      },
    });
    const second = await tx.supplier.create({
      data: {
        tenantId,
        name: "Mira's Camp",
        shareBps: 4000,
        contact: "mira@example.com",
        notes: "Sample supplier created by demo data.",
      },
    });

    for (const resource of resources) {
      const deliveries = [
        { supplierId: first.id, quantity: 800 },
        { supplierId: second.id, quantity: 400 },
      ];
      for (const entry of deliveries) {
        const delivery = await tx.delivery.create({
          data: {
            tenantId,
            supplierId: entry.supplierId,
            resourceId: resource.id,
            quantity: entry.quantity,
            unitCost: 0,
            receivedAt,
            note: "Demo data",
          },
        });
        await tx.lot.create({
          data: {
            tenantId,
            deliveryId: delivery.id,
            supplierId: entry.supplierId,
            resourceId: resource.id,
            quantityReceived: entry.quantity,
            quantityRemaining: entry.quantity,
            receivedAt,
          },
        });
      }
    }

    await logAudit(tx, {
      tenantId,
      userId: session.user.id,
      action: "demo.loaded",
      entity: "tenant",
      entityId: tenantId,
      detail: "Sample suppliers and deliveries created.",
    });
  });

  revalidatePath("/");
  revalidatePath("/inventory");
  revalidatePath("/suppliers");
  redirect("/inventory?demo=1");
}
