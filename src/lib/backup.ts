import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { themeTierOk, type ThemeId } from "./themes";

/**
 * JSON backup format + restore logic.
 *
 * The exporter writes original row ids so relations can be rebuilt. The
 * importer never trusts those ids for writes: it creates new rows and keeps
 * old -> new id maps for every parent table. This keeps restores safe even if
 * the file was edited by hand.
 */

export const BACKUP_VERSION = 1;

const safeInt = z
  .number()
  .int()
  .refine((value) => Number.isSafeInteger(value), "Amount is too large");
const nonNegative = safeInt.refine((value) => value >= 0, "Amount cannot be negative");
const dateString = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");
const themeString = z.enum([
  "light",
  "dark",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "indigo",
  "violet",
  "custom",
]);
const numberFormatString = z.enum(["full", "compact"]);

const resourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  unitLabel: z.string().max(40).default("units"),
  unitPrice: nonNegative.default(0),
  lowStockThreshold: nonNegative.default(0),
  sortOrder: safeInt.default(0),
  archived: z.boolean().default(false),
  createdAt: dateString.optional(),
});

const levelSchema = z.object({
  id: z.string().optional(),
  level: safeInt.min(1).max(999),
  maxCargoValue: nonNegative,
  taxRateBps: safeInt.min(0).max(10_000).default(0),
  flatFee: nonNegative.default(0),
  minTax: nonNegative.default(0),
  notes: z.string().max(500).optional().nullable(),
});

const supplierSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  shareBps: safeInt.min(0).max(10_000).default(5000),
  contact: z.string().max(200).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  archived: z.boolean().default(false),
  isSystem: z.boolean().default(false),
  createdAt: dateString.optional(),
});

const deliverySchema = z.object({
  id: z.string().min(1),
  supplierId: z.string().min(1),
  resourceId: z.string().min(1),
  quantity: nonNegative,
  unitCost: nonNegative.default(0),
  receivedAt: dateString,
  note: z.string().max(2000).optional().nullable(),
  createdAt: dateString.optional(),
});

const lotSchema = z.object({
  id: z.string().min(1),
  deliveryId: z.string().optional().nullable(),
  supplierId: z.string().min(1),
  resourceId: z.string().min(1),
  quantityReceived: nonNegative,
  quantityRemaining: nonNegative,
  receivedAt: dateString,
  createdAt: dateString.optional(),
});

const saleLineSchema = z.object({
  id: z.string().min(1),
  resourceId: z.string().min(1),
  quantity: nonNegative,
  unitPrice: nonNegative,
  lineTotal: nonNegative,
});

const tripItemSchema = z.object({
  id: z.string().optional(),
  resourceId: z.string().min(1),
  quantity: nonNegative,
  unitPrice: nonNegative,
  value: nonNegative,
});

const tripSchema = z.object({
  id: z.string().min(1),
  seq: safeInt,
  level: safeInt,
  capacity: nonNegative,
  cargoValue: nonNegative,
  tax: nonNegative,
  items: z.array(tripItemSchema).default([]),
});

const consumptionSchema = z.object({
  id: z.string().optional(),
  saleLineId: z.string().min(1),
  lotId: z.string().min(1),
  supplierId: z.string().min(1),
  quantity: nonNegative,
  unitPrice: nonNegative,
  shareBps: safeInt.min(0).max(10_000),
  shareAmount: nonNegative,
});

const saleSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1).max(60),
  customerName: z.string().min(1).max(120),
  soldAt: dateString,
  status: z.enum(["draft", "posted", "void"]).default("posted"),
  notes: z.string().max(2000).optional().nullable(),
  grossTotal: nonNegative.default(0),
  taxTotal: nonNegative.default(0),
  netTotal: nonNegative.default(0),
  supplierShareTotal: nonNegative.default(0),
  createdAt: dateString.optional(),
  postedAt: dateString.optional().nullable(),
  voidedAt: dateString.optional().nullable(),
  voidReason: z.string().max(2000).optional().nullable(),
  lines: z.array(saleLineSchema).default([]),
  trips: z.array(tripSchema).default([]),
  consumptions: z.array(consumptionSchema).default([]),
});

const ledgerSchema = z.object({
  id: z.string().optional(),
  supplierId: z.string().min(1),
  type: z.string().min(1).max(40),
  amount: safeInt,
  refType: z.string().max(40).optional().nullable(),
  refId: z.string().optional().nullable(),
  occurredAt: dateString,
  note: z.string().max(2000).optional().nullable(),
  createdAt: dateString.optional(),
});

const paymentSchema = z.object({
  id: z.string().min(1),
  supplierId: z.string().min(1),
  saleId: z.string().optional().nullable(),
  amount: nonNegative,
  method: z.string().max(60).default("cash"),
  paidAt: dateString,
  note: z.string().max(2000).optional().nullable(),
  voidedAt: dateString.optional().nullable(),
  createdAt: dateString.optional(),
});

const tenantSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  currency: z.string().min(1).max(20).optional(),
  theme: themeString.optional(),
  themeAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
  numberFormat: numberFormatString.optional(),
  perSalePayments: z.boolean().optional(),
});

export const backupSchema = z.object({
  version: z.literal(BACKUP_VERSION),
  tenant: tenantSchema.optional(),
  resources: z.array(resourceSchema).default([]),
  levels: z.array(levelSchema).default([]),
  suppliers: z.array(supplierSchema).default([]),
  deliveries: z.array(deliverySchema).default([]),
  lots: z.array(lotSchema).default([]),
  sales: z.array(saleSchema).default([]),
  ledger: z.array(ledgerSchema).default([]),
  payments: z.array(paymentSchema).default([]),
});

export type Backup = z.infer<typeof backupSchema>;

function mapped(map: Map<string, string>, oldId: string, label: string): string {
  const id = map.get(oldId);
  if (!id) throw new Error(`Backup references a missing ${label} (${oldId}).`);
  return id;
}

function optionalDate(value: string | null | undefined): Date | undefined {
  return value ? new Date(value) : undefined;
}

/**
 * Restores a validated backup into a tenant. Must be called inside a
 * transaction: the caller gets all-or-nothing behaviour.
 */
export async function restoreBackup(
  tx: Prisma.TransactionClient,
  tenantId: string,
  backup: Backup,
): Promise<void> {
  const currentTenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: true },
  });

  // Clear the tenant's business data. Order matters for foreign keys.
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
  // Delete system suppliers too: the backup is the source of truth here.
  await tx.supplier.deleteMany({ where: { tenantId } });

  const resourceIdMap = new Map<string, string>();
  for (const resource of backup.resources) {
    const created = await tx.resource.create({
      data: {
        tenantId,
        name: resource.name,
        unitLabel: resource.unitLabel || "units",
        unitPrice: BigInt(resource.unitPrice),
        lowStockThreshold: BigInt(resource.lowStockThreshold),
        sortOrder: resource.sortOrder,
        archived: resource.archived,
        ...(optionalDate(resource.createdAt)
          ? { createdAt: optionalDate(resource.createdAt) }
          : {}),
      },
    });
    resourceIdMap.set(resource.id, created.id);
  }

  for (const level of backup.levels) {
    await tx.tradingPostLevel.create({
      data: {
        tenantId,
        level: level.level,
        maxCargoValue: BigInt(level.maxCargoValue),
        taxRateBps: level.taxRateBps,
        flatFee: BigInt(level.flatFee),
        minTax: BigInt(level.minTax),
        notes: level.notes ?? null,
      },
    });
  }

  const supplierIdMap = new Map<string, string>();
  for (const supplier of backup.suppliers) {
    const created = await tx.supplier.create({
      data: {
        tenantId,
        name: supplier.name,
        shareBps: supplier.shareBps,
        contact: supplier.contact ?? null,
        notes: supplier.notes ?? null,
        archived: supplier.archived,
        isSystem: supplier.isSystem,
        ...(optionalDate(supplier.createdAt)
          ? { createdAt: optionalDate(supplier.createdAt) }
          : {}),
      },
    });
    supplierIdMap.set(supplier.id, created.id);
  }

  const deliveryIdMap = new Map<string, string>();
  for (const delivery of backup.deliveries) {
    const created = await tx.delivery.create({
      data: {
        tenantId,
        supplierId: mapped(supplierIdMap, delivery.supplierId, "supplier"),
        resourceId: mapped(resourceIdMap, delivery.resourceId, "resource"),
        quantity: BigInt(delivery.quantity),
        unitCost: BigInt(delivery.unitCost),
        receivedAt: new Date(delivery.receivedAt),
        note: delivery.note ?? null,
        ...(optionalDate(delivery.createdAt)
          ? { createdAt: optionalDate(delivery.createdAt) }
          : {}),
      },
    });
    deliveryIdMap.set(delivery.id, created.id);
  }

  const lotIdMap = new Map<string, string>();
  for (const lot of backup.lots) {
    const created = await tx.lot.create({
      data: {
        tenantId,
        deliveryId: lot.deliveryId ? mapped(deliveryIdMap, lot.deliveryId, "delivery") : null,
        supplierId: mapped(supplierIdMap, lot.supplierId, "supplier"),
        resourceId: mapped(resourceIdMap, lot.resourceId, "resource"),
        quantityReceived: BigInt(lot.quantityReceived),
        quantityRemaining: BigInt(lot.quantityRemaining),
        receivedAt: new Date(lot.receivedAt),
        ...(optionalDate(lot.createdAt) ? { createdAt: optionalDate(lot.createdAt) } : {}),
      },
    });
    lotIdMap.set(lot.id, created.id);
  }

  const saleIdMap = new Map<string, string>();
  const saleLineIdMap = new Map<string, string>();
  for (const sale of backup.sales) {
    const created = await tx.sale.create({
      data: {
        tenantId,
        reference: sale.reference,
        customerName: sale.customerName,
        soldAt: new Date(sale.soldAt),
        status: sale.status,
        notes: sale.notes ?? null,
        grossTotal: BigInt(sale.grossTotal),
        taxTotal: BigInt(sale.taxTotal),
        netTotal: BigInt(sale.netTotal),
        supplierShareTotal: BigInt(sale.supplierShareTotal),
        postedAt: sale.postedAt ? new Date(sale.postedAt) : null,
        voidedAt: sale.voidedAt ? new Date(sale.voidedAt) : null,
        voidReason: sale.voidReason ?? null,
        ...(optionalDate(sale.createdAt) ? { createdAt: optionalDate(sale.createdAt) } : {}),
      },
    });
    saleIdMap.set(sale.id, created.id);

    for (const line of sale.lines) {
      const createdLine = await tx.saleLine.create({
        data: {
          saleId: created.id,
          resourceId: mapped(resourceIdMap, line.resourceId, "resource"),
          quantity: BigInt(line.quantity),
          unitPrice: BigInt(line.unitPrice),
          lineTotal: BigInt(line.lineTotal),
        },
      });
      saleLineIdMap.set(line.id, createdLine.id);
    }

    for (const trip of sale.trips) {
      const createdTrip = await tx.trip.create({
        data: {
          saleId: created.id,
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
            resourceId: mapped(resourceIdMap, item.resourceId, "resource"),
            quantity: BigInt(item.quantity),
            unitPrice: BigInt(item.unitPrice),
            value: BigInt(item.value),
          },
        });
      }
    }

    for (const consumption of sale.consumptions) {
      await tx.lotConsumption.create({
        data: {
          saleId: created.id,
          saleLineId: mapped(saleLineIdMap, consumption.saleLineId, "sale line"),
          lotId: mapped(lotIdMap, consumption.lotId, "lot"),
          supplierId: mapped(supplierIdMap, consumption.supplierId, "supplier"),
          quantity: BigInt(consumption.quantity),
          unitPrice: BigInt(consumption.unitPrice),
          shareBps: consumption.shareBps,
          shareAmount: BigInt(consumption.shareAmount),
        },
      });
    }
  }

  const paymentIdMap = new Map<string, string>();
  for (const payment of backup.payments) {
    const created = await tx.payment.create({
      data: {
        tenantId,
        supplierId: mapped(supplierIdMap, payment.supplierId, "supplier"),
        saleId: payment.saleId ? mapped(saleIdMap, payment.saleId, "sale") : null,
        amount: BigInt(payment.amount),
        method: payment.method,
        paidAt: new Date(payment.paidAt),
        note: payment.note ?? null,
        voidedAt: payment.voidedAt ? new Date(payment.voidedAt) : null,
        ...(optionalDate(payment.createdAt)
          ? { createdAt: optionalDate(payment.createdAt) }
          : {}),
      },
    });
    paymentIdMap.set(payment.id, created.id);
  }

  for (const entry of backup.ledger) {
    let refId: string | null = null;
    if (entry.refId) {
      if (entry.refType === "sale") {
        refId = saleIdMap.get(entry.refId) ?? null;
      } else if (entry.refType === "payment") {
        refId = paymentIdMap.get(entry.refId) ?? null;
      } else {
        refId = entry.refId;
      }
    }

    await tx.supplierLedgerEntry.create({
      data: {
        tenantId,
        supplierId: mapped(supplierIdMap, entry.supplierId, "supplier"),
        type: entry.type,
        amount: BigInt(entry.amount),
        refType: entry.refType ?? null,
        refId,
        occurredAt: new Date(entry.occurredAt),
        note: entry.note ?? null,
        ...(optionalDate(entry.createdAt) ? { createdAt: optionalDate(entry.createdAt) } : {}),
      },
    });
  }

  // Rebuild the current-month meter from the restored sales.
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const salesThisMonth = await tx.sale.count({
    where: {
      tenantId,
      status: "posted",
      OR: [{ postedAt: { gte: monthStart } }, { postedAt: null, soldAt: { gte: monthStart } }],
    },
  });

  const tenantData: Prisma.TenantUpdateInput = {
    salesThisMonth,
    monthResetAt: nextMonth,
  };
  const meta = backup.tenant;
  if (meta) {
    if (meta.name) tenantData.name = meta.name;
    if (meta.currency) tenantData.currency = meta.currency;
    if (meta.numberFormat) tenantData.numberFormat = meta.numberFormat;
    if (meta.perSalePayments !== undefined) tenantData.perSalePayments = meta.perSalePayments;

    // Never restore a theme the current plan cannot use.
    const plan = currentTenant?.plan ?? "basic";
    if (meta.theme && meta.theme !== "custom" && themeTierOk(plan, meta.theme as ThemeId)) {
      tenantData.theme = meta.theme;
    }
    if (
      meta.theme === "custom" &&
      meta.themeAccent &&
      themeTierOk(plan, "custom" as ThemeId)
    ) {
      tenantData.theme = "custom";
      tenantData.themeAccent = meta.themeAccent;
    } else if (meta.theme && meta.theme !== "custom") {
      tenantData.themeAccent = null;
    }
  }

  await tx.tenant.update({ where: { id: tenantId }, data: tenantData });
}
