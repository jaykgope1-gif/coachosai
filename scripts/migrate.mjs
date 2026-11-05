// Applies any pending database migrations from ./drizzle, then exits.
// Uses only runtime dependencies, so it works in the production image
// (drizzle-kit is a development tool). Safe to run on every start: migrations
// already applied are skipped.
import "dotenv/config";
import fs from "node:fs";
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

/** Migrations in ./drizzle not yet recorded in the database (drizzle records each one's timestamp). */
async function pendingMigrations(connection) {
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"));
  let lastApplied = 0;
  try {
    const [rows] = await connection.query("select max(created_at) as last from __drizzle_migrations");
    lastApplied = Number(rows[0]?.last ?? 0);
  } catch {
    // A brand-new database has no migrations table yet: everything is pending.
  }
  return journal.entries.filter(entry => entry.when > lastApplied).map(entry => entry.tag);
}

const connection = await mysql.createConnection(connectionOptions(url, process.env.DATABASE_CA_CERT));
let pending = [];
try {
  pending = await pendingMigrations(connection);
  if (pending.length > 0) console.log(`[Migrate] Applying ${pending.length} migration(s): ${pending.join(", ")}`);
  await migrate(drizzle(connection), { migrationsFolder });
  console.log("[Migrate] Database is up to date");
} catch (error) {
  // Never print the connection string or query values: only the message's first line.
  const message = (error instanceof Error ? error.message : String(error)).split(/\r?\n/)[0];
  console.error(`[Migrate] Failed: ${message}`);
  console.error(
    [
      "[Migrate] The app was NOT started, so nothing ran against a half-changed database.",
      `[Migrate] Migrations that were due: ${pending.join(", ") || "(unknown)"}.`,
      "[Migrate] MySQL can't undo table changes, so part of a migration may already be applied.",
      "[Migrate] What to do: see DEPLOY.md, 'If a migration fails'. In short: restore the backup taken",
      "[Migrate] before this deploy, or fix the database by hand, then redeploy. Don't keep redeploying.",
    ].join(String.fromCharCode(10))
  );
  process.exitCode = 1;
} finally {
  await connection.end();
}
