/**
 * Set an account's plan locally, without going through billing.
 *
 * Usage:
 *   npm run user:set-plan -- <email> <basic|mid|premium>
 *
 * Billing only handles paid upgrades, so this is the quickest way to exercise
 * the lower tiers during local development. It sets the account to active with
 * no expiry and records an audit entry. Run it on the machine hosting the app.
 */
import { PrismaClient } from "@prisma/client";
import { isPlan, planLabel, workspaceLimit } from "../src/lib/entitlements";

const prisma = new PrismaClient();

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const plan = (process.argv[3] ?? "").trim().toLowerCase();

  if (!email || !isPlan(plan)) {
    console.error("Usage: npm run user:set-plan -- <email> <basic|mid|premium>");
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

  const before = user.plan;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { plan, subscriptionStatus: "active", subscriptionExpiresAt: null },
    });

    const membership = user.memberships[0];
    if (membership) {
      await tx.auditLog.create({
        data: {
          tenantId: membership.tenantId,
          userId: user.id,
          action: "plan.set.cli",
          entity: "user",
          entityId: user.id,
          detail: `Plan set to ${plan} from the command line.`,
        },
      });
    }
  });

  console.log("");
  console.log(`Plan for ${email}: ${planLabel(before)} → ${planLabel(plan)}`);
  console.log(`Workspace limit: ${workspaceLimit(plan)}.`);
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
