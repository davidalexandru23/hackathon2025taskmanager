
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient({

});


const shutdown = async (code = 0) => {
  try {
    await prisma.$disconnect();
  } catch {}
  process.exit(code);
};

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
