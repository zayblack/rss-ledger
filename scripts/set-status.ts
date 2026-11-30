/**
 * Set an account's subscription status locally, for testing read-only mode.
 *
 * Usage:
 *   npm run user:set-status -- <email> <active|past_due|canceled|expired>
 *
 * "expired" also sets a past expiry date. "active" clears the expiry so writes
 * are enabled again. Run it on the machine that hosts the app.
 */
import { PrismaClient } from "@prisma/client";
import { isReadOnly } from "../src/lib/entitlements";

const prisma = new PrismaClient();
const STATUSES = ["active", "past_due", "canceled", "expired"] as const;

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const status = (process.argv[3] ?? "").trim().toLowerCase();

  if (!email || !STATUSES.includes(status as (typeof STATUSES)[number])) {
    console.error(`Usage: npm run user:set-status -- <email> <${STATUSES.join("|")}>`);
    process.exit(1);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      memberships: { orderBy: { createdAt: "asc" }, take: 1, select: { tenantId: true } },
    },
  });
  if (!user) {
    console.error(`No account found for ${email}.`);
    process.exit(1);
  }

  const expiresAt = status === "expired" ? new Date(Date.now() - 86_400_000) : null;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { subscriptionStatus: status, subscriptionExpiresAt: expiresAt },
    });

    const membership = user.memberships[0];
    if (membership) {
      await tx.auditLog.create({
        data: {
          tenantId: membership.tenantId,
          userId: user.id,
          action: "subscription.status.cli",
          entity: "user",
          entityId: user.id,
          detail: `Subscription status set to ${status} from the command line.`,
        },
      });
    }
  });

  console.log("");
  console.log(`${email}: ${user.plan} plan, status ${status}.`);
  console.log(
    isReadOnly(user.plan, status, expiresAt)
      ? "Account is now READ-ONLY until it is set back to active."
      : "Account can make changes.",
  );
  console.log("");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
