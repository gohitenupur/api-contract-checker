import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envFile = fileURLToPath(new URL("../.env", import.meta.url));

export default function setup(): void {
  if (existsSync(envFile)) loadEnvFile(envFile);

  const testUrl = process.env.DATABASE_URL_TEST;
  const developmentUrl = process.env.DATABASE_URL;
  if (!testUrl || !developmentUrl) {
    throw new Error(
      "DATABASE_URL_TEST and DATABASE_URL are required. Copy .env.example to .env and configure both database URLs."
    );
  }

  let testDatabase: URL;
  let developmentDatabase: URL;
  try {
    testDatabase = new URL(testUrl);
    developmentDatabase = new URL(developmentUrl);
  } catch {
    throw new Error("Database URLs are invalid. Check DATABASE_URL and DATABASE_URL_TEST in .env.");
  }

  if (
    !["postgres:", "postgresql:"].includes(testDatabase.protocol) ||
    !testDatabase.pathname.endsWith("_test") ||
    (testDatabase.hostname === developmentDatabase.hostname &&
      (testDatabase.port || "5432") === (developmentDatabase.port || "5432") &&
      testDatabase.pathname === developmentDatabase.pathname)
  ) {
    throw new Error("DATABASE_URL_TEST must point to a separate PostgreSQL database whose name ends in _test.");
  }

  const prismaCli = fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url));
  try {
    execFileSync(process.execPath, [prismaCli, "migrate", "deploy", "--schema", "packages/db/prisma/schema.prisma"], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: testUrl },
      stdio: "pipe"
    });
  } catch {
    throw new Error(
      "Could not prepare the test database. Start PostgreSQL with 'docker compose up -d postgres', " +
        "check DATABASE_URL_TEST in .env, and ensure the database exists and the user can apply migrations."
    );
  }
}
