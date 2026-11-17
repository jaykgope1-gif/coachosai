import "dotenv/config";
import { countClients, getCoachByEmail } from "../server/db";
import { seedRosterForCoach } from "../server/seed";

/**
 * Loads the labelled sample roster (9 fictional clients, their programs and
 * check-ins, and a sample template) into one coach account, so you can try
 * This week, planned vs done and templates on your laptop. Only for an
 * account with no clients yet; remove it later with Clients -> Start fresh.
 */
const args = process.argv.slice(2);
const email = args[args.indexOf("--email") + 1]?.trim().toLowerCase();

if (!email || !email.includes("@")) {
  console.error("Usage: pnpm sample:load --email you@example.com");
  process.exit(1);
}

const coach = await getCoachByEmail(email);
if (!coach) {
  console.error(`No coach account found for ${email}. Sign up in the app first.`);
  process.exit(1);
}
if ((await countClients(coach.id)) > 0) {
  console.error("That account already has clients. Sample data only loads into an empty account (use Start fresh first).");
  process.exit(1);
}
await seedRosterForCoach(coach.id);
console.log(`Loaded the sample roster into ${email}. Every sample client is labelled "Sample data".`);
process.exit(0);
