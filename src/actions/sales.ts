"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertWritable, requireSession, requireManager } from "@/lib/auth";
import { planSale, type PlanLine } from "@/lib/calc";
import { canUse, entitlementsFor, EntitlementError } from "@/lib/entitlements";
import { nextSaleReference } from "@/lib/references";
import { floorBps, toNumber } from "@/lib/money";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { parseDateInput } from "@/lib/format";

class ActionError extends Error {}

const saleSchema = z.object({
  customerName: z.string().trim().min(1, "Enter a customer name.").max(120),
  soldAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid sale date."),
  notes: z.string().max(2000).optional(),
  level: z.number().int().min(1).max(999),
  lines: z
    .array(
      z.object({
        resourceId: z.string().min(1),
        quantity: z
          .number()
          .int()
          .positive("Quantities must be whole numbers.")
          .max(Number.MAX_SAFE_INTEGER),
        unitPrice: z
          .number()
          .int()
          .positive("Unit prices must be whole numbers.")
          .max(Number.MAX_SAFE_INTEGER),
      }),
    )
    .min(1, "Add at least one resource.")
    .max(50),
});

export type CreateSaleInput = z.infer<typeof saleSchema>;
export type CreateSaleResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

/**
 * Reads the tenant's existing references and delegates the numbering rule to
 * the pure helper. Concurrent posts can still pick the same number;
 * createSaleAction retries on the unique conflict.
 */
async function nextReferenceForTenant(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<string> {
  const rows = await tx.sale.findMany({
    where: { tenantId },
    select: { reference: true },
  });
  return nextSaleReference(rows.map((row) => row.reference));
}

function isReferenceConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }
  const target = error.meta?.target;
  return Array.isArray(target) ? target.includes("reference") : true;
}

export async function createSaleAction(
  input: CreateSaleInput,
): Promise<CreateSaleResult> {
  const session = await requireSession();
  assertWritable(session);
  const tenantId = session.tenant.id;

  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid sale." };
  }

  const data = parsed.data;
  const soldAt = parseDateInput(data.soldAt);
  if (!soldAt) return { ok: false, error: "Choose a valid sale date." };

  for (const line of data.lines) {
    if (!Number.isSafeInteger(line.quantity * line.unitPrice)) {
      return { ok: false, error: "That sale total is too large. Reduce the quantity or price." };
    }
  }

  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const saleId = await prisma.$transaction(
        async (tx) => {
          // Entitlement: enforce the monthly sale cap atomically. The counter is
          // reset and incremented in the same transaction as the sale, so two
          // concurrent posts cannot both claim the last slot.
          const tenant = await tx.tenant.findUnique({
            where: { id: tenantId },
            select: { salesThisMonth: true, monthResetAt: true },
          });
          if (!tenant) throw new ActionError("Workspace not found.");

          const now = new Date();
          const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
          await tx.tenant.updateMany({
            where: {
              id: tenantId,
              OR: [{ monthResetAt: null }, { monthResetAt: { lte: now } }],
            },
            data: { salesThisMonth: 0, monthResetAt: nextMonth },
          });

          const entitlement = entitlementsFor(session.plan);
          const limit = entitlement.limits.salesPerMonth;
          const meter = await tx.tenant.updateMany({
            where: {
              id: tenantId,
              ...(Number.isFinite(limit) ? { salesThisMonth: { lt: limit } } : {}),
            },
            data: { salesThisMonth: { increment: 1 }, monthResetAt: nextMonth },
          });
          if (meter.count === 0) {
            throw new EntitlementError("limit_reached", entitlement.plan, {
              limitKey: "salesPerMonth",
              message: "You've reached the monthly sale limit for your plan. Upgrade to continue.",
            });
          }

          const level = await tx.tradingPostLevel.findUnique({
            where: { tenantId_level: { tenantId, level: data.level } },
          });
          if (!level) {
            throw new ActionError(`Trading post level ${data.level} is not configured.`);
          }

          const resourceIds = [...new Set(data.lines.map((line) => line.resourceId))];
          const resources = await tx.resource.findMany({
            where: { tenantId, id: { in: resourceIds }, archived: false },
          });
          const resourceMap = new Map(resources.map((resource) => [resource.id, resource]));
          if (resourceMap.size !== resourceIds.length) {
            throw new ActionError("One of the selected resources is no longer available.");
          }

          const planLines: PlanLine[] = data.lines.map((line) => {
            const resource = resourceMap.get(line.resourceId)!;
            return {
              resourceId: line.resourceId,
              name: resource.name,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
            };
          });

          const planned = planSale(planLines, {
            level: level.level,
            maxCargoValue: toNumber(level.maxCargoValue),
            taxRateBps: level.taxRateBps,
            flatFee: toNumber(level.flatFee),
            minTax: toNumber(level.minTax),
          });
          if (!planned.ok) throw new ActionError(planned.error);
          const plan = planned.plan;

          const stockRows = await tx.lot.groupBy({
            by: ["resourceId"],
            where: { tenantId, resourceId: { in: resourceIds } },
            _sum: { quantityRemaining: true },
          });
          const stockMap = new Map(
            stockRows.map((row) => [row.resourceId, toNumber(row._sum.quantityRemaining)]),
          );

          for (const line of data.lines) {
            const available = stockMap.get(line.resourceId) ?? 0;
            if (line.quantity > available) {
              throw new ActionError(
                `Not enough ${resourceMap.get(line.resourceId)!.name}: need ${line.quantity}, have ${available}.`,
              );
            }
          }

          const reference = await nextReferenceForTenant(tx, tenantId);

          const sale = await tx.sale.create({
            data: {
              tenantId,
              reference,
              customerName: data.customerName,
              soldAt,
              notes: data.notes?.trim() || null,
              status: "draft",
            },
          });

          const suppliers = await tx.supplier.findMany({ where: { tenantId } });
          const supplierMap = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
          const credits = new Map<string, number>();

          for (const line of data.lines) {
            const resource = resourceMap.get(line.resourceId)!;
            const lineTotal = line.quantity * line.unitPrice;

            const createdLine = await tx.saleLine.create({
              data: {
                saleId: sale.id,
                resourceId: line.resourceId,
                quantity: BigInt(line.quantity),
                unitPrice: BigInt(line.unitPrice),
                lineTotal: BigInt(lineTotal),
              },
            });

            let need = line.quantity;
            const lots = await tx.lot.findMany({
              where: {
                tenantId,
                resourceId: line.resourceId,
                quantityRemaining: { gt: 0 },
              },
              orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
            });

            for (const lot of lots) {
              if (need <= 0) break;
              const take = Math.min(need, toNumber(lot.quantityRemaining));
              if (take <= 0) continue;

              const supplier = supplierMap.get(lot.supplierId);
              if (!supplier) {
                throw new ActionError("A supplier attached to this stock no longer exists.");
              }

              const shareAmount = floorBps(take * line.unitPrice, supplier.shareBps);

              await tx.lot.update({
                where: { id: lot.id },
                data: { quantityRemaining: { decrement: BigInt(take) } },
              });

              await tx.lotConsumption.create({
                data: {
                  saleId: sale.id,
                  saleLineId: createdLine.id,
                  lotId: lot.id,
                  supplierId: lot.supplierId,
                  quantity: BigInt(take),
                  unitPrice: BigInt(line.unitPrice),
                  shareBps: supplier.shareBps,
                  shareAmount: BigInt(shareAmount),                },
              });

              credits.set(lot.supplierId, (credits.get(lot.supplierId) ?? 0) + shareAmount);
              need -= take;
            }

            if (need > 0) {
              throw new ActionError(
                `Stock for ${resource.name} changed while planning. Refresh and try again.`,
              );
            }
          }

          for (const trip of plan.trips) {
            const createdTrip = await tx.trip.create({
              data: {
                saleId: sale.id,
                seq: trip.seq,
                level: trip.level,
                capacity: BigInt(trip.capacity),
                cargoValue: BigInt(trip.cargoValue),
                tax: BigInt(trip.tax),
              },
            });

            for (const item of trip.items) {
              await tx.tripItem.create({
                data: {
                  tripId: createdTrip.id,
                  resourceId: item.resourceId,
                  quantity: BigInt(item.quantity),
                  unitPrice: BigInt(item.unitPrice),
                  value: BigInt(item.value),
                },
              });
            }
          }

          let supplierShareTotal = 0;
          for (const [supplierId, amount] of credits) {
            supplierShareTotal += amount;
            if (amount <= 0) continue;
            await tx.supplierLedgerEntry.create({
              data: {
                tenantId,
                supplierId,
                type: "credit",
                amount: BigInt(amount),
                refType: "sale",
                refId: sale.id,
                occurredAt: soldAt,
                note: `Sale ${reference}`,
              },
            });
          }

          await tx.sale.update({
            where: { id: sale.id },
            data: {
              status: "posted",
              postedAt: new Date(),
              grossTotal: BigInt(plan.gross),
              taxTotal: BigInt(plan.tax),
              netTotal: BigInt(plan.net),
              supplierShareTotal: BigInt(supplierShareTotal),
            },
          });

          await logAudit(tx, {
            tenantId,
            userId: session.user.id,
            action: "sale.posted",
            entity: "sale",
            entityId: sale.id,
            detail: `${reference} · ${data.customerName} · gross ${plan.gross} · tax ${plan.tax} · net ${plan.net}`,
          });

          // Low-stock notifications.
          const remainingRows = await tx.lot.groupBy({
            by: ["resourceId"],
            where: { tenantId },
            _sum: { quantityRemaining: true },
          });
          const remainingMap = new Map(
            remainingRows.map((row) => [row.resourceId, toNumber(row._sum.quantityRemaining)]),
          );
          const lowStockAlerts = canUse(session.plan, "lowStockAlerts");
          for (const resource of resourceMap.values()) {
            const remaining = remainingMap.get(resource.id) ?? 0;
            const threshold = toNumber(resource.lowStockThreshold);
            if (threshold > 0 && remaining <= threshold) {
              if (!lowStockAlerts) continue;
              // Avoid spamming duplicate unread alerts for the same resource.
              const existing = await tx.notification.findFirst({
                where: {
                  tenantId,
                  type: "low_stock",
                  title: `Low stock: ${resource.name}`,
                  readAt: null,
                },
              });
              if (existing) continue;
              await notify(
                {
                  tenantId,
                  userId: null,
                  type: "low_stock",
                  title: `Low stock: ${resource.name}`,
                  body: `${remaining} ${resource.unitLabel} remaining (threshold ${threshold}).`,
                },
                tx,
              );
            } else if (threshold > 0 && remaining > threshold) {
              // Stock recovered above threshold: clear any stale unread alert so a
              // future dip can notify again.
              await tx.notification.updateMany({
                where: {
                  tenantId,
                  type: "low_stock",
                  title: `Low stock: ${resource.name}`,
                  readAt: null,
                },
                data: { readAt: new Date() },
              });
            }
          }

          return sale.id;
        },
        { timeout: 20_000 },
      );

      revalidatePath("/");
      revalidatePath("/sales");
      revalidatePath("/inventory");
      revalidatePath("/suppliers");
      revalidatePath("/notifications");
      revalidatePath("/", "layout");

      return { ok: true, id: saleId };
    } catch (error) {
      if (error instanceof ActionError) {
        return { ok: false, error: error.message };
      }
      if (error instanceof EntitlementError) {
        return { ok: false, error: error.message };
      }
      if (isReferenceConflict(error) && attempt < MAX_ATTEMPTS) continue;
      console.error("createSaleAction", error);
      return { ok: false, error: "Could not post the sale. Please try again." };
    }
  }

  return { ok: false, error: "Could not post the sale. Please try again." };
}

export async function markSaleSharePaidAction(formData: FormData): Promise<void> {
  const session = await requireManager();
  assertWritable(session);
  const tenantId = session.tenant.id;
  const saleId = String(formData.get("saleId") ?? "");
  const supplierId = String(formData.get("supplierId") ?? "");
  if (!saleId || !supplierId) redirect("/sales");

  if (!session.tenant.perSalePayments) redirect(`/sales/${saleId}`);

  const sale = await prisma.sale.findFirst({ where: { id: saleId, tenantId, status: "posted" } });
  if (!sale) redirect(`/sales/${saleId}`);

  const supplier = await prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
  if (!supplier) redirect(`/sales/${saleId}`);

  const consumptions = await prisma.lotConsumption.findMany({ where: { saleId, supplierId } });
  const share = consumptions.reduce((s, c) => s + toNumber(c.shareAmount), 0);
  if (share <= 0) redirect(`/sales/${saleId}`);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { saleId_supplierId: { saleId, supplierId } },
      });
      if (existing && !existing.voidedAt) return;

      const paidAt = new Date();
      const payment = existing
        ? await tx.payment.update({
            where: { id: existing.id },
            data: {
              amount: BigInt(share),
              method: "sale-share",
              paidAt,
              note: `Sale ${sale.reference} share`,
              voidedAt: null,
            },
          })
        : await tx.payment.create({
            data: {
              tenantId,
              supplierId,
              saleId,
              amount: BigInt(share),
              method: "sale-share",
              paidAt,
              note: `Sale ${sale.reference} share`,
            },
          });

      await tx.supplierLedgerEntry.create({
        data: {
          tenantId,
          supplierId,
          type: "payment",
          amount: -BigInt(share),
          refType: "payment",
          refId: payment.id,
          occurredAt: paidAt,
          note: `Sale ${sale.reference} share paid`,
        },
      });
      await logAudit(tx, {
        tenantId,
        userId: session.user.id,
        action: "payment.recorded",
        entity: "payment",
        entityId: payment.id,
        detail: `${share} to ${supplier.name} for ${sale.reference}`,
      });
    });
  } catch (err) {
    // A concurrent click won the race; the unique (saleId, supplierId)
    // constraint keeps a single payment for this share.
    if (
      !(err instanceof Prisma.PrismaClientKnownRequestError) ||
      err.code !== "P2002"
    ) {
      throw err;
    }
  }

  revalidatePath(`/sales/${saleId}`);
  revalidatePath("/suppliers");
  redirect(`/sales/${saleId}`);
}

export async function voidSaleAction(formData: FormData): Promise<void> {
  const session = await requireManager();
  assertWritable(session);
  const tenantId = session.tenant.id;
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!id) redirect("/sales");
  if (reason.length < 3) {
    redirect(`/sales/${id}?error=${encodeURIComponent("Add a short reason for voiding.")}`);
  }

  const result = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findFirst({ where: { id, tenantId } });
    if (!sale || sale.status !== "posted") {
      return { error: "Only posted sales can be voided." as string | null };
    }

    const consumptions = await tx.lotConsumption.findMany({ where: { saleId: id } });
    for (const consumption of consumptions) {
      await tx.lot.update({
        where: { id: consumption.lotId },
        data: { quantityRemaining: { increment: consumption.quantity } },
      });
    }

    const credits = await tx.supplierLedgerEntry.findMany({
      where: { tenantId, refType: "sale", refId: id, type: "credit" },
    });
    for (const credit of credits) {
      await tx.supplierLedgerEntry.create({
        data: {
          tenantId,
          supplierId: credit.supplierId,
          type: "reversal",
          amount: -credit.amount,
          refType: "sale",
          refId: id,
          occurredAt: new Date(),
          note: `Voided ${sale.reference}: ${reason}`,
        },
      });
    }

    // Void any per-sale share payments and reverse their ledger entries so the
    // supplier balance reflects the voided sale.
    const payments = await tx.payment.findMany({
      where: { tenantId, saleId: id, voidedAt: null },
    });
    for (const payment of payments) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { voidedAt: new Date() },
      });
      const paymentEntries = await tx.supplierLedgerEntry.findMany({
        where: { tenantId, refType: "payment", refId: payment.id, type: "payment" },
      });
      for (const entry of paymentEntries) {
        await tx.supplierLedgerEntry.create({
          data: {
            tenantId,
            supplierId: entry.supplierId,
            type: "reversal",
            amount: -entry.amount,
            refType: "payment",
            refId: payment.id,
            occurredAt: new Date(),
            note: `Voided ${sale.reference}: ${reason}`,
          },
        });
      }
    }

    await tx.sale.update({
      where: { id },
      data: { status: "void", voidedAt: new Date(), voidReason: reason },
    });

    // Voided sales no longer count toward the monthly cap.
    const now = new Date();
    if (
      sale.postedAt &&
      sale.postedAt.getUTCFullYear() === now.getUTCFullYear() &&
      sale.postedAt.getUTCMonth() === now.getUTCMonth()
    ) {
      await tx.tenant.updateMany({
        where: { id: tenantId, salesThisMonth: { gt: 0 } },
        data: { salesThisMonth: { decrement: 1 } },
      });
    }

    await logAudit(tx, {
      tenantId,
      userId: session.user.id,
      action: "sale.voided",
      entity: "sale",
      entityId: id,
      detail: reason,
    });

    return { error: null as string | null };
  });

  revalidatePath("/");
  revalidatePath("/sales");
  revalidatePath(`/sales/${id}`);
  revalidatePath("/inventory");
  revalidatePath("/suppliers");

  if (result.error) {
    redirect(`/sales/${id}?error=${encodeURIComponent(result.error)}`);
  }
  redirect(`/sales/${id}`);
}

export async function deleteDraftAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  assertWritable(session);
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/sales");

  await prisma.sale.deleteMany({
    where: { id, tenantId: session.tenant.id, status: "draft" },
  });

  revalidatePath("/sales");
  redirect("/sales");
}
