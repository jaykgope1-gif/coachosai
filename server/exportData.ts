import { strToU8, zipSync } from "fflate";
import { toCsv } from "@shared/clientData";
import { formatCustomAnswer } from "@shared/checkInForm";
import type { ExportData } from "./db";
import { todayIso } from "./logs";

/**
 * "Export all data": the coach's clients, check-ins, logs, programs, notes and
 * weekly actions as CSV files in one zip. Private link tokens are left out
 * (they work like passwords); photos aren't included.
 */

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : "");
const yesNo = (value: boolean) => (value ? "yes" : "no");

export function buildExportFiles(data: ExportData, now = new Date()): Record<string, string> {
  const nameOf = new Map(data.clients.map(client => [client.id, client.name]));
  const who = (clientId: number) => [clientId, nameOf.get(clientId) ?? ""];

  const files: Record<string, string> = {
    "clients.csv": toCsv([
      ["client id", "name", "email", "phone", "goal", "experience level", "sessions per week", "equipment", "injuries / notes", "key lift", "added on", "sample data"],
      ...data.clients.map(client => [
        client.id,
        client.name,
        client.email ?? "",
        client.phone ?? "",
        client.goal,
        client.experienceLevel,
        client.daysPerWeek,
        client.equipment,
        client.injuriesNotes,
        client.focusLift,
        iso(client.startedOn).slice(0, 10),
        yesNo(client.isSample),
      ]),
    ]),
    "check-ins.csv": toCsv([
      ["client id", "client", "submitted at (UTC)", "energy (1-5)", "sessions completed", "sleep (1-5)", "pain or niggles", "wants help with", "your other questions", "AI summary", "flag", "flag reason", "read"],
      ...data.checkIns.map(row => [
        ...who(row.clientId),
        iso(row.submittedAt),
        row.answers.energy,
        row.answers.sessionsCompleted,
        row.answers.sleep,
        row.answers.pain,
        row.answers.helpRequest,
        (row.answers.custom ?? []).map(answer => `${answer.label}: ${formatCustomAnswer(answer)}`).join("; "),
        row.summary,
        row.flag,
        row.flagReason,
        yesNo(row.isRead),
      ]),
    ]),
    "bodyweight-logs.csv": toCsv([
      ["client id", "client", "date", "weight (kg)", "entered by"],
      ...data.bodyweights.map(row => [...who(row.clientId), row.loggedOn, row.weightKg, row.enteredBy]),
    ]),
    "lift-logs.csv": toCsv([
      ["client id", "client", "date", "exercise", "sets", "reps", "weight (kg)", "note", "entered by"],
      ...data.lifts.map(row => [...who(row.clientId), row.loggedOn, row.exercise, row.sets, row.reps, row.weightKg, row.note ?? "", row.enteredBy]),
    ]),
    "workout-sessions.csv": toCsv([
      ["client id", "client", "date", "session", "focus", "status", "program day id", "note", "source"],
      ...data.sessions.map(row => [
        ...who(row.clientId),
        todayIso(new Date(row.performedAt)),
        row.name,
        row.focus,
        row.status,
        row.programDayId ?? "",
        row.note ?? "",
        row.source === "coach" ? "logged by coach" : "sample data",
      ]),
    ]),
    "programs.csv": toCsv([
      ["program id", "client id", "client", "title", "status", "summary", "coach notes", "created at (UTC)", "updated at (UTC)"],
      ...data.programs.map(row => [row.id, ...who(row.clientId), row.title, row.status, row.summary, row.coachNotes, iso(row.createdAt), iso(row.updatedAt)]),
    ]),
    "program-exercises.csv": toCsv([
      ["program id", "client", "day", "focus", "exercise", "sets", "reps", "exercise notes"],
      ...data.programs.flatMap(row =>
        row.days.flatMap(day =>
          day.exercises.map(exercise => [row.id, nameOf.get(row.clientId) ?? "", day.day, day.focus, exercise.name, exercise.sets, exercise.reps, exercise.notes])
        )
      ),
    ]),
    "coach-notes.csv": toCsv([
      ["client id", "client", "notes", "updated at (UTC)"],
      ...data.notes.map(row => [...who(row.clientId), row.body, iso(row.updatedAt)]),
    ]),
    "weekly-actions.csv": toCsv([
      ["client id", "client", "week of", "outcome", "your note", "reasons at the time", "at (UTC)"],
      ...data.actions.map(row => [...who(row.clientId), row.weekStart, row.outcome, row.note ?? "", row.signals, iso(row.createdAt)]),
    ]),
  };
  files["README.txt"] = [
    `CoachOS AI data export, ${todayIso(now)}`,
    "",
    "One CSV file per kind of data; open them in Excel, Numbers or Google Sheets.",
    "Rows link up by 'client id' (and 'program id' for program exercises).",
    "Times marked (UTC) are in UTC. Weights are in kilograms.",
    "",
    "Not included: progress photos, and the private check-in, training-log and program links",
    "(they work like passwords; you can make new ones from each client's page).",
    "Text a spreadsheet might run as a formula starts with an apostrophe (').",
    "",
  ].join("\r\n");
  return files;
}

export function buildExportZip(data: ExportData, now = new Date()): Uint8Array {
  const files = buildExportFiles(data, now);
  const entries: Record<string, Uint8Array> = {};
  // A byte-order mark so Excel reads accented names as UTF-8.
  for (const [name, text] of Object.entries(files)) entries[name] = strToU8(name.endsWith(".csv") ? `﻿${text}` : text);
  return zipSync(entries, { level: 6, mtime: now });
}

export function exportFileName(now = new Date()): string {
  return `coachos-export-${todayIso(now)}.zip`;
}
