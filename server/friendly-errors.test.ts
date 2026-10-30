import type { AddressInfo } from "node:net";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SUPPORT_EMAIL } from "@shared/const";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(async () => {
    throw new Error("connect ECONNREFUSED 127.0.0.1:3306 (secret-internal-detail)");
  }),
}));

const { appRouter } = await import("./routers");
const { createContext } = await import("./_core/context");

let server: ReturnType<express.Express["listen"]>;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("unexpected server errors", () => {
  it("reach the screen as a next step with the support email, never technical details", async () => {
    const input = encodeURIComponent(JSON.stringify({ json: { token: "token-abcdefgh" } }));
    const response = await fetch(`${base}/api/trpc/checkIns.form?input=${input}`);
    const body = await response.text();
    expect(response.status).toBe(500);
    expect(body).toContain("Something went wrong on our side");
    expect(body).toContain(SUPPORT_EMAIL);
    expect(body).not.toContain("ECONNREFUSED");
    expect(body).not.toContain("secret-internal-detail");
  });
});
