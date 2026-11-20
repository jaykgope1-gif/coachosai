import { beforeEach, describe, expect, it, vi } from "vitest";
import { inviteFromSearch, inviteLink, inviteMessage } from "@shared/access";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  saveAccessRequest: vi.fn(async () => undefined),
  getAccessRequest: vi.fn(async () => null),
  setAccessRequestStatus: vi.fn(async () => true),
  createBetaInvite: vi.fn(async (input: { code: string; label: string }) => ({ id: 1, ...input })),
  listAccessRequests: vi.fn(async () => []),
}));
vi.mock("./_core/errorLog", async importOriginal => ({
  ...(await importOriginal<typeof import("./_core/errorLog")>()),
  sendAlert: vi.fn(async () => undefined),
}));

const db = await import("./db");
const { sendAlert } = await import("./_core/errorLog");
const { appRouter } = await import("./routers");
const { resetLimitsForTests } = await import("./limits");

const as = (who: unknown, ip = "198.51.100.80") => appRouter.createCaller({ req: { ip, headers: {}, socket: {} } as never, res: {} as never, coach: who as never });
const visitor = (ip?: string) => as(null, ip);
const admin = { id: 1, email: "founder@example.test", name: "Founder", isAdmin: true, createdAt: new Date() };
const coach = { ...admin, id: 2, isAdmin: false };
const form = { name: "Naledi M", email: "naledi@example.test", whatsappNumber: "082 123 4567", coachingType: "Online coach", clientCount: "11–25", consent: true } as const;

beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.saveAccessRequest).mockClear();
  vi.mocked(db.createBetaInvite).mockClear();
  vi.mocked(db.setAccessRequestStatus).mockClear();
  vi.mocked(sendAlert).mockClear();
});

describe("Request beta access (public landing page)", () => {
  it("saves the request with the WhatsApp number as international digits, and alerts the founder without personal details", async () => {
    await expect(visitor().access.request(form)).resolves.toEqual({ received: true });
    expect(db.saveAccessRequest).toHaveBeenCalledWith({ name: "Naledi M", email: "naledi@example.test", whatsappNumber: "27821234567", coachingType: "Online coach", clientCount: "11–25" });
    const [, alert] = vi.mocked(sendAlert).mock.calls[0];
    expect(alert).not.toMatch(/Naledi|naledi@|2782/);
  });

  it("WhatsApp is optional", async () => {
    await visitor().access.request({ ...form, whatsappNumber: "" });
    expect(db.saveAccessRequest).toHaveBeenCalledWith(expect.objectContaining({ whatsappNumber: null }));
  });

  it("needs consent, a real email and one of the offered answers", async () => {
    await expect(visitor().access.request({ ...form, consent: false as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(visitor().access.request({ ...form, email: "not-an-email" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(visitor().access.request({ ...form, coachingType: "Astrologer" as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(visitor().access.request({ ...form, whatsappNumber: "12" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.saveAccessRequest).not.toHaveBeenCalled();
  });

  it("thanks bots that fill the hidden field, but saves nothing", async () => {
    await expect(visitor().access.request({ ...form, website: "https://spam.example" })).resolves.toEqual({ received: true });
    expect(db.saveAccessRequest).not.toHaveBeenCalled();
    expect(sendAlert).not.toHaveBeenCalled();
  });

  it("allows 5 requests per address per hour", async () => {
    for (let i = 0; i < 5; i++) await visitor("203.0.113.9").access.request(form);
    await expect(visitor("203.0.113.9").access.request(form)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await expect(visitor("203.0.113.10").access.request(form)).resolves.toEqual({ received: true });
  });
});

describe("Admin → Access requests", () => {
  it("is founder-only, checked on the server", async () => {
    await expect(visitor().admin.accessRequests.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(as(coach).admin.accessRequests.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(coach).admin.accessRequests.invite({ id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(admin).admin.accessRequests.list()).resolves.toEqual([]);
  });

  it("Create invite makes one single-use code named after the coach and marks the request invited", async () => {
    vi.mocked(db.getAccessRequest).mockResolvedValueOnce({ id: 7, name: "Naledi M", status: "new", inviteCode: null } as never);
    const result = await as(admin).admin.accessRequests.invite({ id: 7 });
    expect(result.created).toBe(true);
    expect(result.code).toMatch(/^COACHOS-[0-9A-F]{32}$/);
    expect(db.createBetaInvite).toHaveBeenCalledWith(expect.objectContaining({ label: "Naledi M", maxUses: 1 }));
    expect(db.setAccessRequestStatus).toHaveBeenCalledWith(7, "invited", result.code);
  });

  it("a second tap returns the same code instead of making another", async () => {
    vi.mocked(db.getAccessRequest).mockResolvedValueOnce({ id: 7, name: "Naledi M", status: "invited", inviteCode: "COACHOS-ABC12345" } as never);
    await expect(as(admin).admin.accessRequests.invite({ id: 7 })).resolves.toEqual({ code: "COACHOS-ABC12345", created: false });
    expect(db.createBetaInvite).not.toHaveBeenCalled();
  });

  it("a deleted request can't be invited", async () => {
    await expect(as(admin).admin.accessRequests.invite({ id: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("invite message and link", () => {
  it("links to sign-up with the code filled in", () => {
    expect(inviteLink("https://coachos.co.za/", "COACHOS-AB12")).toBe("https://coachos.co.za/login?invite=COACHOS-AB12");
    const message = inviteMessage("  Naledi Mokoena ", "https://coachos.co.za", "COACHOS-AB12");
    expect(message).toMatch(/^Hi Naledi, /);
    expect(message).toContain("\nhttps://coachos.co.za/login?invite=COACHOS-AB12\n");
    expect(message).toContain("COACHOS-AB12. It works once");
  });

  it("only reads something that looks like an invite code from the link", () => {
    expect(inviteFromSearch("?invite=coachos-ab12cd34")).toBe("COACHOS-AB12CD34");
    expect(inviteFromSearch("?invite=<script>")).toBeNull();
    expect(inviteFromSearch("?invite=short")).toBeNull();
    expect(inviteFromSearch("")).toBeNull();
  });
});
