import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) loadEnvFile(envFile);

if (!process.env.DATABASE_URL_TEST) {
  throw new Error("DATABASE_URL_TEST is missing. Copy .env.example to .env and configure the test database.");
}
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
