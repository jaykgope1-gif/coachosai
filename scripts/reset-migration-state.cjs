/**
 * Development helper: clears the starter's migration bookkeeping and its
 * unused `users` table so the CoachOS schema can be generated from scratch.
 * Run once, then use `pnpm db:push` for schema changes.
 */
const mysql = require("mysql2/promise");
(async () => {
  const c = await mysql.createConnection(process.env.DATABASE_URL);
  await c.query("DROP TABLE IF EXISTS `__drizzle_migrations`");
  await c.query("DROP TABLE IF EXISTS `users`");
  const [rows] = await c.query("SHOW TABLES");
  console.log("tables now:", JSON.stringify(rows));
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
