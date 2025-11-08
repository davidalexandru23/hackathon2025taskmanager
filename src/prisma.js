import {PrismaClient} from '@prisma/client';

export const prisma = new PrismaClient();

prisma.$on("beforeExit", () => {
  console.log(" Prisma Client disconnecting...");
});

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  console.log("Prisma disconnected (SIGINT).");
  process.exit(0);
});