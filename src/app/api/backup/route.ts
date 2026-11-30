import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { BACKUP_VERSION } from "@/lib/backup";

export const runtime = "nodejs";

function toNum(v: bigint | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return typeof v === "bigint" ? Number(v) : v;
}

export async function GET() {
  const session = await requireSession();
  const tenantId = session.tenant.id;

  const [tenant, resources, levels, suppliers, deliveries, lots, sales, ledger, payments] =
    await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          name: true,
          currency: true,
          theme: true,
          themeAccent: true,
          numberFormat: true,
          perSalePayments: true,
        },
      }),
      prisma.resource.findMany({ where: { tenantId } }),
      prisma.tradingPostLevel.findMany({ where: { tenantId } }),
      prisma.supplier.findMany({ where: { tenantId } }),
      prisma.delivery.findMany({ where: { tenantId } }),
      prisma.lot.findMany({ where: { tenantId } }),
      prisma.sale.findMany({
        where: { tenantId },
        include: {
          lines: true,
          trips: { include: { items: true } },
          consumptions: true,
        },
      }),
      prisma.supplierLedgerEntry.findMany({ where: { tenantId } }),
      prisma.payment.findMany({ where: { tenantId } }),
    ]);

  const backup = {
    version: BACKUP_VERSION,
    tenant,
    resources: resources.map((r) => ({
      ...r,
      unitPrice: toNum(r.unitPrice),
      lowStockThreshold: toNum(r.lowStockThreshold),
    })),
    levels: levels.map((l) => ({
      ...l,
      maxCargoValue: toNum(l.maxCargoValue),
      flatFee: toNum(l.flatFee),
      minTax: toNum(l.minTax),
    })),
    suppliers: suppliers.map((s) => ({ ...s })),
    deliveries: deliveries.map((d) => ({
      ...d,
      quantity: toNum(d.quantity),
      unitCost: toNum(d.unitCost),
    })),
    lots: lots.map((l) => ({
      ...l,
      quantityReceived: toNum(l.quantityReceived),
      quantityRemaining: toNum(l.quantityRemaining),
    })),
    sales: sales.map((s) => ({
      ...s,
      grossTotal: toNum(s.grossTotal),
      taxTotal: toNum(s.taxTotal),
      netTotal: toNum(s.netTotal),
      supplierShareTotal: toNum(s.supplierShareTotal),
      lines: s.lines.map((l) => ({
        ...l,
        quantity: toNum(l.quantity),
        unitPrice: toNum(l.unitPrice),
        lineTotal: toNum(l.lineTotal),
      })),
      trips: s.trips.map((t) => ({
        ...t,
        capacity: toNum(t.capacity),
        cargoValue: toNum(t.cargoValue),
        tax: toNum(t.tax),
        items: t.items.map((item) => ({
          ...item,
          quantity: toNum(item.quantity),
          unitPrice: toNum(item.unitPrice),
          value: toNum(item.value),
        })),
      })),
      consumptions: s.consumptions.map((c) => ({
        ...c,
        quantity: toNum(c.quantity),
        unitPrice: toNum(c.unitPrice),
        shareAmount: toNum(c.shareAmount),
      })),
    })),
    ledger: ledger.map((e) => ({ ...e, amount: toNum(e.amount) })),
    payments: payments.map((p) => ({ ...p, amount: toNum(p.amount) })),
  };

  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="stockledger-backup-${tenantId}.json"`,
    },
  });
}
