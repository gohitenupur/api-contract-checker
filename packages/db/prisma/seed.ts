import argon2 from "argon2";

import { prisma, type PrismaClient } from "../src/index.js";

export const DEMO_EMAIL = "demo@example.com";
export const DEMO_PROJECT_NAME = "Demo project";

export async function seed(client: PrismaClient = prisma): Promise<void> {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password) {
    throw new Error("SEED_DEMO_PASSWORD must be set before running the seed");
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await client.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { name: "Demo User", passwordHash },
    create: { email: DEMO_EMAIL, passwordHash, name: "Demo User" }
  });

  await client.project.upsert({
    where: { userId_name: { userId: user.id, name: DEMO_PROJECT_NAME } },
    update: {},
    create: { userId: user.id, name: DEMO_PROJECT_NAME }
  });
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("prisma/seed.ts")) {
  seed()
    .finally(async () => {
      await prisma.$disconnect();
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
}
