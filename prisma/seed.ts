import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { seedTenantDefaults } from "../src/lib/defaults";

const prisma = new PrismaClient();

const isProduction = process.env.NODE_ENV === "production";
const OWNER_EMAIL = process.env.SEED_EMAIL ?? "owner@example.com";
const OWNER_PASSWORD = process.env.SEED_PASSWORD ?? (isProduction ? "" : "ledger123");
const SEED_PLAN = process.env.SEED_PLAN ?? (isProduction ? "basic" : "premium");

if (isProduction && (!process.env.SEED_EMAIL || !process.env.SEED_PASSWORD)) {
  console.error(
    "Refusing to seed in production. Set SEED_EMAIL and SEED_PASSWORD (and optionally SEED_PLAN).",
  );
  process.exit(1);
}

if (!["basic", "mid", "premium"].includes(SEED_PLAN)) {
  console.error(`Invalid SEED_PLAN "${SEED_PLAN}". Use basic, mid, or premium.`);
  process.exit(1);
}

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
  if (existing) {
    console.log(`Owner ${OWNER_EMAIL} already exists — nothing to do.`);
    return;
  }

  if (!OWNER_PASSWORD) {
    console.error("SEED_PASSWORD is required in production.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(OWNER_PASSWORD, 10);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: OWNER_EMAIL,
        name: "Workspace Owner",
        passwordHash,
        plan: SEED_PLAN,
        subscriptionStatus: "active",
      },
    });

    const tenant = await tx.tenant.create({
      data: {
        name: "My Trading Post",
        currency: "Credits",
      },
    });

    await tx.membership.create({
      data: { userId: user.id, tenantId: tenant.id, role: "owner" },
    });

    await seedTenantDefaults(tx, tenant.id);

    await tx.auditLog.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        action: "tenant.seeded",
        entity: "tenant",
        entityId: tenant.id,
        detail: "Initial workspace created by seed script.",
      },
    });
  });

  console.log("");
  console.log("  StockLedger is ready.");
  console.log(`  Sign in: ${OWNER_EMAIL}`);
  console.log(`  Password: ${OWNER_PASSWORD}`);
  console.log(`  Plan: ${SEED_PLAN}`);
  console.log("");
  console.log("  Change the password in Settings after your first login.");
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
