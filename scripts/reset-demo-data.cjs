/**
 * Development helper: wipes the demo coach's roster so the next sign-in
 * re-seeds the labelled sample data from a clean slate.
 *
 * Usage: node scripts/reset-demo-data.cjs
 * (Load the project environment first: `. /var/lib/manus/addon-projects/*.env`)
 */
const mysql = require("mysql2/promise");

const DEMO_EMAIL = "coach@coachos.ai";

(async () => {
  const c = await mysql.createConnection(process.env.DATABASE_URL);
  const [coaches] = await c.query("SELECT id FROM coaches WHERE email = ?", [DEMO_EMAIL]);
  if (coaches.length === 0) {
    console.log("No demo coach yet — nothing to reset.");
    await c.end();
    return;
  }
  const coachId = coaches[0].id;
  const [clients] = await c.query("SELECT id FROM clients WHERE coachId = ?", [coachId]);
  const ids = clients.map(row => row.id);
  if (ids.length > 0) {
    await c.query("DELETE FROM checkIns WHERE clientId IN (?)", [ids]);
    await c.query("DELETE FROM workoutSessions WHERE clientId IN (?)", [ids]);
    await c.query("DELETE FROM programs WHERE clientId IN (?)", [ids]);
    await c.query("DELETE FROM coachNotes WHERE clientId IN (?)", [ids]);
    await c.query("DELETE FROM clients WHERE id IN (?)", [ids]);
  }
  await c.query("DELETE FROM coaches WHERE id = ?", [coachId]);
  console.log(`Reset the demo roster (removed ${ids.length} clients).`);
  await c.end();
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
