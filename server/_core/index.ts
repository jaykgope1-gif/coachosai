import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { assertSessionSecret } from "./auth";
import { coachFromRequest } from "./context";
import { pingDb } from "../db";
import { alertSafe, errorMessage, logTrpcError, redactForLog, sendAlert, setServerErrorCounter } from "./errorLog";
import { noteEvent } from "../spikes";
import { registerPhotoRoutes } from "../photoRoutes";
import { startPhotoDeletionRetries } from "../photoService";
import { startActivityPruning } from "../activity";
import { parseTrustProxy } from "../limits";
import { securityHeaders } from "./securityHeaders";
import { lockdownMode } from "./lockdown";
import { MAX_BATCH_CALLS } from "@shared/const";

async function startServer() {
  assertSessionSecret();
  setServerErrorCounter(() => noteEvent("serverErrors"));
  if (lockdownMode() !== "off") console.warn(`[Startup] COACHOS_LOCKDOWN=${lockdownMode()}: the kill switch is ON.`);
  if (!process.env.GEMINI_API_KEY) {
    console.warn("[Startup] GEMINI_API_KEY is not set: AI program drafts and check-in summaries are switched off.");
  }
  const app = express();
  const server = createServer(app);

  // Only proxy hops we run ourselves may set the client IP used by rate limits.
  app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));
  app.disable("x-powered-by");
  const headers = securityHeaders(process.env.NODE_ENV === "production");
  app.use((_req, res, next) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  app.use("/admin", async (req, res, next) => {
    let coach;
    try {
      coach = await coachFromRequest(req);
    } catch {
      return res.status(503).type("text/plain").send("We can't reach CoachOS's data right now. Please try again in a minute.");
    }
    if (!coach) {
      return res.status(401).type("text/plain").send("Authentication required.");
    }
    if (!coach.isAdmin) {
      console.warn(
        "[Security] Admin page access denied",
        JSON.stringify({ coachId: coach.id, path: req.path, ip: req.ip ?? "unknown" })
      );
      return res.status(403).type("text/plain").send("Admin access required.");
    }
    return next();
  });

  // Uptime monitors watch this: it fails (503) when the database is unreachable.
  app.get("/api/health", async (_req, res) => {
    const database = await pingDb();
    if (!database) void sendAlert("health", "the database is unreachable (/api/health is failing).");
    res
      .status(database ? 200 : 503)
      .set("Cache-Control", "no-store")
      .json({ status: database ? "ok" : "error", database: database ? "ok" : "unreachable" });
  });

  // Progress photos: raw image upload and (local storage only) signed file links.
  registerPhotoRoutes(app);

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      // One web request may carry a few calls (the app sends up to MAX_BATCH_CALLS),
      // not hundreds: otherwise one request could make hundreds of database lookups.
      maxBatchSize: MAX_BATCH_CALLS,
      onError: logTrpcError,
    })
  );

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Last stop for errors outside tRPC (static files, admin gate, page rendering).
  app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    // Oversized or unreadable request bodies are the sender's problem, not a server failure.
    const bodyError = (error as { type?: string; status?: number } | null) ?? {};
    if (bodyError.type === "entity.too.large" || bodyError.status === 413) {
      return res.status(413).json({ error: { message: "That's too much to send in one go. Please shorten it and try again." } });
    }
    if (bodyError.type === "entity.parse.failed") {
      return res.status(400).json({ error: { message: "We couldn't read that request. Please try again." } });
    }
    console.error(
      "[Error] Unhandled request error",
      JSON.stringify({ method: req.method, path: redactForLog(req.path), message: redactForLog(errorMessage(error)) }),
      error instanceof Error ? redactForLog(error.stack ?? "") : ""
    );
    void sendAlert(`express:${req.path}`, `${req.method} ${req.path} failed: ${alertSafe(errorMessage(error))}`);
    noteEvent("serverErrors");
    if (res.headersSent) return next(error);
    res.status(500).type("text/plain").send("Something went wrong. Please try again.");
  });

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid PORT");
  }
  server.on("error", error => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
  startPhotoDeletionRetries();
  startActivityPruning();

  // Demo data is retained for recovery but is not recreated or exposed in the
  // public production environment unless explicitly enabled.
}

process.on("unhandledRejection", reason => {
  console.error("[Error] Unhandled promise rejection:", redactForLog(reason instanceof Error ? reason.stack ?? reason.message : String(reason)));
});

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
