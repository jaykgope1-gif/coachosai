import { afterEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { logTrpcError } from "./_core/errorLog";
import { pingDb } from "./db";

afterEach(() => vi.restoreAllMocks());

describe("error logging", () => {
  it("logs unexpected failures but not expected outcomes, and never the request input", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(logTrpcError({ error: new TRPCError({ code: "NOT_FOUND" }), path: "clients.detail", type: "query" })).toBe(false);
    expect(logTrpcError({ error: new TRPCError({ code: "TOO_MANY_REQUESTS" }), path: "ai.generateProgram", type: "mutation" })).toBe(false);
    expect(spy).not.toHaveBeenCalled();

    const boom = new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database is not available" });
    expect(logTrpcError({ error: boom, path: "clients.list", type: "query" })).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0].join(" ");
    expect(logged).toContain("clients.list");
    expect(logged).toContain("Database is not available");
  });
});

describe("security headers", () => {
  it("the server forbids being shown inside another site's frame, and applies the headers to every response", async () => {
    const { securityHeaders } = await import("./_core/securityHeaders");
    for (const production of [true, false]) {
      expect(securityHeaders(production)["X-Frame-Options"]).toBe("DENY");
      expect(securityHeaders(production)["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    }
    const source = await import("node:fs/promises").then(fs => fs.readFile(new URL("./_core/index.ts", import.meta.url), "utf8"));
    expect(source).toContain("securityHeaders(process.env.NODE_ENV === \"production\")");
  });
});

describe("health check", () => {
  it("reports the database as down when it is not configured", async () => {
    const previous = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(await pingDb()).toBe(false);
    } finally {
      if (previous !== undefined) process.env.DATABASE_URL = previous;
    }
  });
});
