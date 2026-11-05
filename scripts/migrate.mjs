// Applies any pending database migrations from ./drizzle, then exits.
// Uses only runtime dependencies, so it works in the production image
// (drizzle-kit is a development tool). Safe to run on every start: migrations
// already applied are skipped.
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[Migrate] DATABASE_URL is not set");
  process.exit(1);
}

const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
// Same rules as server/_core/dbConnection.ts (managed-database CA certificate support).
function connectionOptions(databaseUrl, caCert) {
  const parsed = new URL(databaseUrl);
  parsed.searchParams.delete("ssl-mode");
  const ca = caCert?.trim().replace(/\\n/g, "\n");
  if (!ca) return { uri: parsed.toString() };
  parsed.searchParams.delete("ssl");
  return { uri: parsed.toString(), ssl: { ca, rejectUnauthorized: true } };
}

const connection = await mysql.createConnection(connectionOptions(url, process.env.DATABASE_CA_CERT));
try {
  await migrate(drizzle(connection), { migrationsFolder });
  console.log("[Migrate] Database is up to date");
} catch (error) {
  console.error("[Migrate] Failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await connection.end();
}
