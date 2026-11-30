import { prisma } from "../src/lib/db";

async function main() {
  const result = await prisma.supplier.updateMany({
    where: { name: "Inventory adjustments", isSystem: false },
    data: { isSystem: true },
  });
  console.log(`Backfilled ${result.count} system supplier(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
