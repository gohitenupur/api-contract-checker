import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type * as Db from "@api/db";
import { beforeAll, describe, expect, it } from "vitest";

let prisma: typeof Db.prisma;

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

describe("@api/db package import", () => {
  beforeAll(async () => {
    applyTestMigrations();
    ({ prisma } = await import("@api/db"));
  });

  it("runs a query through the package-name import", async () => {
    const userCount = await prisma.user.count();

    expect(userCount).toBeGreaterThanOrEqual(0);
  });
});
