import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { PrismaClient } from "@prisma/client";
import { beforeAll, describe, expect, it } from "vitest";

let prisma: PrismaClient;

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

describe("check result retention", () => {
  beforeAll(async () => {
    applyTestMigrations();
    ({ prisma } = await import("./index.js"));
  });

  it("keeps an incident and clears first_result_id when its result is deleted", async () => {
    const suffix = randomUUID();
    const user = await prisma.user.create({
      data: {
        email: `retention-${suffix}@example.com`,
        passwordHash: "not-used-in-this-test",
        name: "Retention Test"
      }
    });
    const project = await prisma.project.create({ data: { userId: user.id, name: `Retention ${suffix}` } });
    const monitor = await prisma.monitor.create({
      data: {
        projectId: project.id,
        name: "Retention monitor",
        url: "https://example.com",
        headersEncrypted: Buffer.from("{}")
      }
    });
    const contract = await prisma.contract.create({
      data: {
        monitorId: monitor.id,
        version: 1,
        jsonSchema: { type: "object" },
        sampleResponse: {}
      }
    });
    const checkResult = await prisma.checkResult.create({
      data: {
        monitorId: monitor.id,
        contractId: contract.id,
        scheduledAt: new Date(),
        startedAt: new Date(),
        passed: false,
        responseMs: 100,
        responseBytes: 0,
        violations: []
      }
    });
    const incident = await prisma.incident.create({
      data: {
        monitorId: monitor.id,
        openedAt: new Date(),
        firstResultId: checkResult.id,
        summary: "Retention test incident"
      }
    });

    await prisma.checkResult.delete({ where: { id: checkResult.id } });

    const retainedIncident = await prisma.incident.findUniqueOrThrow({ where: { id: incident.id } });
    expect(retainedIncident.firstResultId).toBeNull();
  });
});
