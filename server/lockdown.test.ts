import { afterEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  listClients: vi.fn(async () => []),
  listBetaInvites: vi.fn(async () => []),
  getCoachByEmail: vi.fn(async () => undefined),
}));

const { appRouter } = await import("./routers");
const { lockdownMode, lockdownRefusal } = await import("./_core/lockdown");

const coach = { id: 4, email: "c@example.test", name: "Coach", isAdmin: false } as never;
const founder = { id: 1, email: "f@example.test", name: "Founder", isAdmin: true } as never;
const as = (who: unknown) => appRouter.createCaller({ req: { ip: "198.51.100.30", headers: {}, socket: {} } as never, res: { cookie: vi.fn() } as never, coach: who as never });
const request = { name: "Naledi", email: "n@example.test", coachingType: "Online coach", clientCount: "1–10", consent: true } as const;
const signup = { name: "Eve", email: "e@example.test", password: "password-123", inviteCode: "COACHOS-ABCDEF12" };

afterEach(() => {
  delete process.env.COACHOS_LOCKDOWN;
});

describe("kill switch: COACHOS_LOCKDOWN", () => {
  it("is off unless set to signups or all", () => {
    for (const value of [undefined, "", "yes", "true", "off"]) {
      if (value === undefined) delete process.env.COACHOS_LOCKDOWN;
      else process.env.COACHOS_LOCKDOWN = value;
      expect(lockdownMode()).toBe("off");
    }
    process.env.COACHOS_LOCKDOWN = " Signups ";
    expect(lockdownMode()).toBe("signups");
  });

  it("signups: refuses sign-up, the beta form and the demo; coaches carry on", async () => {
    process.env.COACHOS_LOCKDOWN = "signups";
    await expect(as(null).auth.signup(signup)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("sign-ups are paused") });
    await expect(as(null).access.request(request)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(as(null).auth.demoLogin()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(as(coach).clients.list()).resolves.toEqual([]);
  });

  it("all: refuses everything for everyone except logging in and the founder", async () => {
    process.env.COACHOS_LOCKDOWN = "all";
    await expect(as(coach).clients.list()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("paused") });
    await expect(as(null).checkIns.form({ token: "abcdefgh12345678" })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(as(null).auth.signup(signup)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(as(null).auth.me()).resolves.toBeNull();
    await expect(as(null).auth.login({ email: "nobody@example.test", password: "x" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(as(founder).admin.invites.list()).resolves.toEqual([]);
    await expect(as(founder).clients.list()).resolves.toEqual([]);
  });

  it("covers every call: any new procedure goes through the switch too", () => {
    expect(lockdownRefusal("some.futureProcedure", false, "all")).toMatch(/paused/);
    expect(lockdownRefusal("some.futureProcedure", false, "signups")).toBeNull();
  });
});
