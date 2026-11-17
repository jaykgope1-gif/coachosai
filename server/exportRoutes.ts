import type { Express, Request, Response } from "express";
import { coachFromRequest } from "./_core/context";
import { alertSafe, errorMessage, sendAlert } from "./_core/errorLog";
import * as db from "./db";
import { buildExportZip, exportFileName } from "./exportData";
import { enforceLimit } from "./limits";

/**
 * GET /api/export: the signed-in coach's data as a zip of CSV files. A plain
 * route (not tRPC) so the browser can download it as a file.
 */
async function handleExport(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  let coach;
  try {
    coach = await coachFromRequest(req);
  } catch {
    return res.status(503).json({ error: "Can't reach the database right now. Please try again in a minute." });
  }
  if (!coach) return res.status(401).json({ error: "Please log in again to export your data." });
  try {
    enforceLimit("export", coach.id);
  } catch (error) {
    return res.status(429).json({ error: error instanceof Error ? error.message : "Please try again later." });
  }
  try {
    const zip = buildExportZip(await db.getExportData(coach.id));
    res
      .status(200)
      .set("Content-Type", "application/zip")
      .set("Content-Disposition", `attachment; filename="${exportFileName()}"`)
      .send(Buffer.from(zip));
  } catch (error) {
    console.error("[Error] Export failed", JSON.stringify({ coachId: coach.id, message: alertSafe(errorMessage(error)) }), error instanceof Error ? error.stack : "");
    void sendAlert("export", `Data export failed: ${alertSafe(errorMessage(error))}`);
    res.status(500).json({ error: "The export didn't work. Please try again, or contact support." });
  }
}

export function registerExportRoutes(app: Express) {
  app.get("/api/export", handleExport);
}
