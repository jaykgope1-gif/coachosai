import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  DEMO_COACH_EMAIL,
  DEMO_COACH_NAME,
} from "@shared/const";
import {
  checkIns,
  clients,
  coachNotes,
  coaches,
  workoutSessions,
  type Coach,
} from "../drizzle/schema";
import { hashPassword } from "./_core/auth";
import { countClients, createCoach, getCoachByEmail, getDb } from "./db";
import { SAMPLE_CLIENTS } from "./sampleData";
import { SAMPLE_SUMMARIES } from "./sampleSummaries";

const DAY_MS = 1000 * 60 * 60 * 24;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

/**
 * Copies the labelled sample roster into a coach's own rows so the app looks
 * alive on first open and every coach's edits stay private to them.
 *
 * Idempotent: does nothing once the coach already has clients.
 */
export async function seedRosterForCoach(coachId: number): Promise<void> {
  if ((await countClients(coachId)) > 0) return;
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  for (const sample of SAMPLE_CLIENTS) {
    const [client] = await db
      .insert(clients)
      .values({
        coachId,
        name: sample.name,
        email: sample.email,
        goal: sample.goal,
        experienceLevel: sample.experienceLevel,
        daysPerWeek: sample.daysPerWeek,
        equipment: sample.equipment,
        injuriesNotes: sample.injuriesNotes,
        focusLift: sample.focusLift,
        startWeightKg: sample.startWeightKg,
        currentWeightKg: sample.currentWeightKg,
        sessionsPlanned: sample.sessionsPlanned,
        sessionsCompleted: sample.sessionsCompleted,
        missedCheckIns: sample.missedCheckIns,
        progress: sample.progress,
        checkInToken: nanoid(24),
        startedOn: daysAgo(sample.startedDaysAgo),
        isSample: true,
      })
      .$returningId();

    if (sample.sessions.length > 0) {
      await db.insert(workoutSessions).values(
        sample.sessions.map(session => ({
          clientId: client.id,
          performedAt: daysAgo(session.daysAgo),
          name: session.name,
          focus: session.focus,
          volumeKg: session.volumeKg,
          status: session.status,
        }))
      );
    }

    if (sample.checkIns.length > 0) {
      await db.insert(checkIns).values(
        sample.checkIns.map(checkIn => {
          const generated = SAMPLE_SUMMARIES[checkIn.key];
          return {
            clientId: client.id,
            submittedAt: daysAgo(checkIn.daysAgo),
            answers: checkIn.answers,
            summary:
              generated?.summary ??
              "Sample check-in. Open the Check-ins screen and press “Regenerate summary” to run this through the live AI model.",
            flag: generated?.flag ?? ("ok" as const),
            flagReason: generated?.flagReason ?? "",
            source: "sample" as const,
            isRead: checkIn.read,
          };
        })
      );
    }

    await db.insert(coachNotes).values({ clientId: client.id, body: sample.notes });
  }
}

/** Explicit recovery-only demo seeding; production does not call this by default. */
export async function ensureDemoCoach(): Promise<Coach> {
  const demoPassword = process.env.COACHOS_DEMO_PASSWORD;
  if (!demoPassword) {
    throw new Error("[Seed] COACHOS_DEMO_PASSWORD is required only when demo recovery is explicitly enabled");
  }
  const existing = await getCoachByEmail(DEMO_COACH_EMAIL);
  const coach =
    existing ??
    (await createCoach({
      email: DEMO_COACH_EMAIL,
      name: DEMO_COACH_NAME,
      passwordHash: hashPassword(demoPassword),
      isDemo: true,
    }));
  await seedRosterForCoach(coach.id);
  return coach;
}

export async function coachExists(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const rows = await db.select().from(coaches).where(eq(coaches.id, id)).limit(1);
  return rows.length > 0;
}
