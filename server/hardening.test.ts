import { describe, expect, it, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import { assertSessionSecret, createSessionToken, verifyPassword, hashPassword, verifySessionToken } from "./_core/auth";
import { deriveStatus } from "./db";
import { enforceLimit, parseTrustProxy, requestIp, resetLimitsForTests } from "./limits";
import { clientInitials, validateCheckInSummaryForTests } from "./ai";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

describe("client status derivation", () => {
  it("marks quiet clients at risk and recent flagged clients as needing attention", () => {
    expect(deriveStatus({ lastCheckInAt: new Date(Date.now() - 11 * 86400000), missedCheckIns: 0, latestFlag: "ok", sessionsPlanned: 3, sessionsCompleted: 3 }).status).toBe("at_risk");
    expect(deriveStatus({ lastCheckInAt: new Date(), missedCheckIns: 0, latestFlag: "attention", sessionsPlanned: 3, sessionsCompleted: 3 }).status).toBe("needs_attention");
  });
});

describe("auth", () => {
  it("verifies a correct password and rejects a bad one", () => {
    const stored = hashPassword("correct horse battery staple");
    expect(verifyPassword("correct horse battery staple", stored)).toBe(true);
    expect(verifyPassword("wrong password", stored)).toBe(false);
  });
  it("round-trips a signed session", () => {
    const token = createSessionToken({ id: 7, email: "coach@example.com" });
    expect(verifySessionToken(token)?.coachId).toBe(7);
    expect(verifySessionToken(`${token}x`)).toBeNull();
  });
  it("rejects an expired session", () => {
    const body = Buffer.from(JSON.stringify({ coachId: 7, email: "coach@example.com", iat: 1, exp: 1 })).toString("base64url");
    const signature = createHmac("sha256", process.env.APP_SESSION_SECRET!).update(body).digest("base64url");
    expect(verifySessionToken(`${body}.${signature}`)).toBeNull();
  });
  it("fails loudly for a missing or short application secret", () => {
    const previous = process.env.APP_SESSION_SECRET;
    process.env.APP_SESSION_SECRET = "short";
    expect(() => assertSessionSecret()).toThrow(/APP_SESSION_SECRET.*64/);
    process.env.APP_SESSION_SECRET = previous;
  });
  it("does not depend on the platform JWT secret for application sessions", () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousJwt = process.env.MANUS_JWT_SECRET;
    process.env.NODE_ENV = "production";
    delete process.env.MANUS_JWT_SECRET;
    expect(() => assertSessionSecret()).not.toThrow();
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousJwt === undefined) delete process.env.MANUS_JWT_SECRET;
    else process.env.MANUS_JWT_SECRET = previousJwt;
  });
});

describe("rate limits", () => {
  beforeEach(() => resetLimitsForTests());
  it("stops repeated public submissions", () => {
    for (let i = 0; i < 5; i++) enforceLimit("publicSubmit", "token-a", "ip-a");
    expect(() => enforceLimit("publicSubmit", "token-a", "ip-a")).toThrow(/reached the limit for now/);
  });
});

/** Starts a throwaway Express app and returns the IP that requestIp() resolved. */
async function resolvedIp(trustProxy: string | undefined, forwardedFor?: string): Promise<string> {
  const app = express();
  app.set("trust proxy", parseTrustProxy(trustProxy));
  app.get("/ip", (req, res) => res.send(requestIp(req)));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/ip`, {
      headers: forwardedFor ? { "X-Forwarded-For": forwardedFor } : {},
    });
    return await response.text();
  } finally {
    server.close();
  }
}

describe("client IP for rate limits", () => {
  it("ignores a spoofed X-Forwarded-For when no proxy is trusted", async () => {
    const ip = await resolvedIp(undefined, "203.0.113.7");
    expect(ip).not.toBe("203.0.113.7");
    expect(ip).toMatch(/127\.0\.0\.1/);
  });
  it("with one trusted proxy, uses the hop the proxy appended, not the client's own value", async () => {
    // Client sent "203.0.113.7"; our proxy appended the real address "198.51.100.4".
    expect(await resolvedIp("1", "203.0.113.7, 198.51.100.4")).toBe("198.51.100.4");
  });
  it("refuses TRUST_PROXY=true and treats empty/false as no proxy", () => {
    expect(() => parseTrustProxy("true")).toThrow(/TRUST_PROXY/);
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy("false")).toBe(false);
    expect(parseTrustProxy("2")).toBe(2);
  });
});

describe("client names sent to the AI", () => {
  it("are reduced to initials", () => {
    expect(clientInitials("Sam Example")).toBe("S.E.");
    expect(clientInitials("  maria  de la cruz ")).toBe("M.D.L.");
    expect(clientInitials("Jo")).toBe("J.");
    expect(clientInitials("   ")).toBe("Client");
  });
});

describe("AI output validation", () => {
  it("accepts only a usable summary shape and normalizes flags", () => {
    expect(validateCheckInSummaryForTests({ summary: "Completed 3 of 4 sessions.", flag: "ok", flagReason: "ignored" })).toEqual({ summary: "Completed 3 of 4 sessions.", flag: "ok", flagReason: "" });
    expect(validateCheckInSummaryForTests({ summary: "", flag: "ok" })).toBeNull();
  });
});
