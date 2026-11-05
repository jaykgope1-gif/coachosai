import { afterEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { logTrpcError, redactLogText } from "./_core/errorLog";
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

  it("never writes the values of a failed database query (links, emails, answers) to the log", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = new Error("Failed query: select * from clients where checkInToken = ? limit ?\nparams: ggoRSKJ5P0z2bKlMFsmJxRGW,1");
    logTrpcError({ error: new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: failed.message, cause: failed }), path: "checkIns.submit", type: "mutation" });
    const logged = spy.mock.calls.flat().join(" ");
    expect(logged).toContain("Failed query: select * from clients");
    expect(logged).not.toContain("ggoRSKJ5P0z2bKlMFsmJxRGW");
    expect(redactLogText("x\nparams: sam@example.com,chest pain\n    at y")).toBe("x\nparams: [hidden]\n    at y");
  });
});

describe("security headers", () => {
  it("the server forbids being shown inside another site's frame", async () => {
    const source = await import("node:fs/promises").then(fs => fs.readFile(new URL("./_core/index.ts", import.meta.url), "utf8"));
    expect(source).toContain('"X-Frame-Options", "DENY"');
    expect(source).toContain("frame-ancestors 'none'");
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
