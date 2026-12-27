import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

let prisma: PrismaClient;
let seed: (client: PrismaClient) => Promise<void>;
let demoEmail: string;
let demoProjectName: string;

function applyTestMigrations(): void {
  const databaseUrl = process.env.DATABASE_URL_TEST;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL_TEST must be set for database tests");
  }

  process.env.DATABASE_URL = databaseUrl;
  const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
  const prismaCli = fileURLToPath(new URL("../../../node_modules/prisma/build/index.js", import.meta.url));
  execFileSync(
    process.execPath,
    [prismaCli, "migrate", "deploy", "--schema", "packages/db/prisma/schema.prisma"],
    { cwd: repoRoot, env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: "inherit" }
  );
}

describe("database seed", () => {
  beforeAll(async () => {
    process.env.SEED_DEMO_PASSWORD ??= "test-demo-password";
    applyTestMigrations();
    ({ prisma } = await import("./index.js"));
    ({ seed, DEMO_EMAIL: demoEmail, DEMO_PROJECT_NAME: demoProjectName } = await import(
      "../prisma/seed.js"
    ));
    await prisma.alertDelivery.deleteMany();
    await prisma.alertChannel.deleteMany();
    await prisma.incident.deleteMany();
    await prisma.checkResult.deleteMany();
    await prisma.contract.deleteMany();
    await prisma.monitor.deleteMany();
    await prisma.project.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.user.deleteMany();
    await seed(prisma);
  });

  it("creates one demo user and project with no monitors", async () => {
    const userCount = await prisma.user.count({ where: { email: demoEmail } });
    const project = await prisma.project.findUnique({
      where: {
        userId_name: {
          userId: (await prisma.user.findUniqueOrThrow({ where: { email: demoEmail } })).id,
          name: demoProjectName
        }
      }
    });
    const monitorCount = project ? await prisma.monitor.count({ where: { projectId: project.id } }) : -1;

    expect(userCount).toBe(1);
    expect(project).not.toBeNull();
    expect(monitorCount).toBe(0);
  });
});
