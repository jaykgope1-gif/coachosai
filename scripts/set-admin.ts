import "dotenv/config";
import { eq } from "drizzle-orm";
import { coaches } from "../drizzle/schema";
import { getDb } from "../server/db";

const args = process.argv.slice(2);
const email = args[args.indexOf("--email") + 1]?.trim().toLowerCase();
const remove = args.includes("--remove");

if (!email || !email.includes("@")) {
  console.error("Usage: pnpm admin:set --email founder@example.com [--remove]");
  process.exit(1);
}

const db = await getDb();
if (!db) throw new Error("Database is not available");
const rows = await db.select({ id: coaches.id, email: coaches.email }).from(coaches).where(eq(coaches.email, email)).limit(1);
if (!rows[0]) {
  console.error(`No coach account found for ${email}. The account must sign up first.`);
  process.exit(1);
}

if (remove) {
  await db.update(coaches).set({ isAdmin: false }).where(eq(coaches.id, rows[0].id));
  console.log(`Removed admin access from ${email}.`);
} else {
  await db.update(coaches).set({ isAdmin: false });
  await db.update(coaches).set({ isAdmin: true }).where(eq(coaches.id, rows[0].id));
  console.log(`Assigned the single admin role to ${email}.`);
}
process.exit(0);
