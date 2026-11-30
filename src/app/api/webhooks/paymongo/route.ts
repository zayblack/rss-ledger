import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PLAN_PRICES, verifyPaymongoSignature, type PaidPlan } from "@/lib/billing";

export const runtime = "nodejs";

type PaymongoAttributes = {
  metadata?: { userId?: string; tenantId?: string; plan?: string } | null;
  status?: string;
  amount?: number;
  currency?: string;
  line_items?: Array<{ amount?: number; currency?: string; quantity?: number }> | null;
  payment_intent?: {
    attributes?: { metadata?: { userId?: string; tenantId?: string; plan?: string } | null };
  } | null;
};

type PaymongoEvent = {
  data?: {
    id?: string;
    attributes?: {
      type?: string;
      data?: {
        id?: string;
        attributes?: PaymongoAttributes;
      };
    };
  };
};

function metadataFor(attributes: PaymongoAttributes | undefined) {
  return attributes?.metadata ?? attributes?.payment_intent?.attributes?.metadata ?? null;
}

function paidAmountMatches(
  attributes: PaymongoAttributes | undefined,
  plan: PaidPlan,
): { ok: boolean; reason?: string } {
  const expected = PLAN_PRICES[plan];
  const lineItems = attributes?.line_items;
  if (Array.isArray(lineItems) && lineItems.length > 0) {
    const item = lineItems[0];
    const quantity = item.quantity ?? 1;
    const total = (item.amount ?? 0) * quantity;
    if (total !== expected.amount) {
      return { ok: false, reason: `amount ${total} does not match ${expected.amount}` };
    }
    if ((item.currency ?? expected.currency) !== expected.currency) {
      return {
        ok: false,
        reason: `currency ${item.currency ?? "missing"} does not match ${expected.currency}`,
      };
    }
    return { ok: true };
  }

  if (typeof attributes?.amount === "number") {
    if (attributes.amount !== expected.amount) {
      return {
        ok: false,
        reason: `amount ${attributes.amount} does not match ${expected.amount}`,
      };
    }
    if (attributes.currency && attributes.currency !== expected.currency) {
      return {
        ok: false,
        reason: `currency ${attributes.currency} does not match ${expected.currency}`,
      };
    }
  }

  // Some PayMongo event shapes do not repeat line items. Signature
  // verification still protects the payload, so accept when no amount is
  // available to compare.
  return { ok: true };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("paymongo-signature");

  if (!verifyPaymongoSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: PaymongoEvent;
  try {
    event = JSON.parse(rawBody) as PaymongoEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const type = event.data?.attributes?.type ?? "unknown";
  const payload = event.data?.attributes?.data;
  const attributes = payload?.attributes;
  const metadata = metadataFor(attributes);
  const tenantId = metadata?.tenantId;
  // Older checkouts only carried tenantId; resolve their owner below.
  const userId = metadata?.userId;
  const plan = metadata?.plan;
  const eventId =
    event.data?.id ??
    createHash("sha256").update(rawBody).digest("hex");

  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.billingEvent.create({
          data: {
            id: eventId,
            type,
            tenantId: tenantId ?? null,
            userId: userId ?? null,
            payload: rawBody.slice(0, 20_000),
          },
        });

        // Billing is account-level. Resolve the account from metadata, or from
        // the tenant's owner for checkouts created before this change.
        let accountUserId = userId ?? null;
        if (!accountUserId && tenantId) {
          const owner = await tx.membership.findFirst({
            where: { tenantId, role: "owner" },
            select: { userId: true },
            orderBy: { createdAt: "asc" },
          });
          accountUserId = owner?.userId ?? null;
        }

        if (
          type === "checkout_session.payment.paid" &&
          accountUserId &&
          (plan === "mid" || plan === "premium")
        ) {
          const amountCheck = paidAmountMatches(attributes, plan);
          if (!amountCheck.ok) {
            console.warn("PayMongo webhook ignored:", amountCheck.reason);
            return;
          }

          const account = await tx.user.findUnique({
            where: { id: accountUserId },
            select: { subscriptionExpiresAt: true },
          });
          if (!account) {
            console.warn("PayMongo webhook for unknown user:", accountUserId);
            return;
          }

          const now = new Date();
          const base =
            account.subscriptionExpiresAt && account.subscriptionExpiresAt.getTime() > now.getTime()
              ? account.subscriptionExpiresAt
              : now;
          const expiresAt = new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000);

          await tx.user.update({
            where: { id: accountUserId },
            data: {
              plan,
              subscriptionStatus: "active",
              subscriptionExpiresAt: expiresAt,
              billingProvider: "paymongo",
              billingSubscriptionId: payload?.id ?? null,
            },
          });
        }

        if (type === "payment.failed" && accountUserId) {
          await tx.user.updateMany({
            where: { id: accountUserId },
            data: { subscriptionStatus: "past_due" },
          });
        }
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    // Duplicate delivery: the transaction already committed the first copy.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    console.error("PayMongo webhook failed", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
