import { afterEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { logTrpcError, redactForLog } from "./_core/errorLog";

describe("redactForLog keeps client details out of server logs", () => {
  it("hides the values Drizzle prints with a failed query, keeping the SQL", () => {
    const message =
      "Failed query: insert into `clients` (`name`, `injuriesNotes`) values (?, ?)\nparams: Sipho Dlamini,Torn ACL left knee";
    const safe = redactForLog(message);
    expect(safe).toContain("insert into `clients`");
    expect(safe).toContain("params: [hidden]");
    expect(safe).not.toMatch(/Sipho|ACL/);
  });

  it("hides duplicate values, email addresses and private link codes", () => {
    expect(redactForLog("Duplicate entry 'thandi@example.com' for key 'coaches.email'")).toBe("Duplicate entry '[hidden]' for key 'coaches.email'");
    expect(redactForLog("could not reach coach thandi.n+beta@example.co.za")).toBe("could not reach coach [email hidden]");
    expect(redactForLog("GET /check-in/wSHjCkTvxx0c5TuVSMtTHuRz failed")).toBe("GET /check-in/[private link] failed");
    expect(redactForLog("/log/abcdefgh12 and /program/localtesttoken0000000000000000ab")).toBe("/log/[private link] and /program/[private link]");
  });

  it("leaves ordinary messages alone", () => {
    expect(redactForLog("Database is not available")).toBe("Database is not available");
  });
});

describe("logTrpcError", () => {
  afterEach(() => vi.restoreAllMocks());
  it("logs the failure with the query values hidden, in both the message and the stack", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = new Error("Failed query: update `coachNotes` set `body` = ?\nparams: Lerato is pregnant");
    logTrpcError({ error: new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: cause.message, cause }), path: "clients.saveNotes", type: "mutation" });
    const logged = spy.mock.calls.flat().join(" ");
    expect(logged).toContain("clients.saveNotes");
    expect(logged).toContain("update `coachNotes`");
    expect(logged).not.toContain("pregnant");
  });
});
