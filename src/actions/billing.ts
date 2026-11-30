"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { createPaymongoCheckoutSession, type PaidPlan } from "@/lib/billing";

export async function createCheckoutAction(formData: FormData): Promise<void> {
  const session = await requireOwner();
  const tenantId = session.tenant.id;

  const plan = String(formData.get("plan") ?? "") as PaidPlan;
  if (plan !== "mid" && plan !== "premium") {
    redirect("/settings/billing?error=invalid-plan");
  }

  let checkoutUrl: string;
  try {
    const checkout = await createPaymongoCheckoutSession({
      userId: session.user.id,
      tenantId,
      plan,
    });
    await prisma.user.update({
      where: { id: session.user.id },
      data: { billingProvider: "paymongo", billingSubscriptionId: checkout.id },
    });
    checkoutUrl = checkout.checkoutUrl;
  } catch (err) {
    console.error("createCheckoutAction", err);
    redirect("/settings/billing?error=checkout-failed");
  }

  // Must stay outside the try: redirect() throws NEXT_REDIRECT, which the
  // catch above would otherwise swallow.
  redirect(checkoutUrl);
}
