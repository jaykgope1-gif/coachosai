import { request, type ClientRequest, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.APP_SESSION_SECRET = "test-session-secret-that-is-at-least-64-characters-long-for-tests-123456";

const LINK = "real-client-link-0001";
vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  getClientByToken: vi.fn(async (token: string) => (token === LINK ? { id: 5, coachId: 1, name: "Sam" } : undefined)),
}));

const db = await import("./db");
const { registerPhotoRoutes, MAX_UPLOADS_AT_ONCE } = await import("./photoRoutes");
const { resetLimitsForTests } = await import("./limits");

let port = 0;
let server: ReturnType<express.Express["listen"]>;
const open: ClientRequest[] = [];

beforeAll(async () => {
  const app = express();
  registerPhotoRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  for (const req of open) req.destroy();
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  resetLimitsForTests();
  vi.mocked(db.getClientByToken).mockClear();
  process.env.PHOTOS_ENABLED = "true";
});

/**
 * Starts a "10 MB" upload, sends only the first 64 KB and never finishes, like
 * an attacker holding the connection. Resolves with the server's answer, or
 * "no answer" if the server is still waiting for the rest of the file.
 */
function slowUpload(headers: Record<string, string> = {}, declaredBytes = 10 * 1024 * 1024 - 1): Promise<number | "no answer"> {
  return new Promise(resolve => {
    const req = request({
      host: "127.0.0.1",
      port,
      method: "POST",
      path: "/api/photos/upload",
      headers: { "content-type": "image/jpeg", "content-length": String(declaredBytes), "x-client-link": LINK, ...headers },
    });
    open.push(req);
    req.on("response", (res: IncomingMessage) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", () => undefined);
    req.write(Buffer.alloc(64 * 1024, 1));
    setTimeout(() => resolve("no answer"), 1500);
  });
}

describe("uploads are checked before the photo is read (pen test #3)", () => {
  it("with photos switched off, the answer comes before the file is sent", async () => {
    process.env.PHOTOS_ENABLED = "false";
    expect(await slowUpload()).toBe(404);
  });

  it("a made-up link is refused before the file is sent", async () => {
    expect(await slowUpload({ "x-client-link": "made-up-link-0001" })).toBe(404);
  });

  it("a file declared bigger than 10 MB is refused at once", async () => {
    expect(await slowUpload({}, 50 * 1024 * 1024)).toBe(413);
  });

  it("anything but a JPEG, PNG or WebP is refused at once", async () => {
    expect(await slowUpload({ "content-type": "image/svg+xml" })).toBe(415);
  });

  it(`at most ${MAX_UPLOADS_AT_ONCE} photos are read into memory at the same moment`, async () => {
    // A real link: these are accepted and the server waits for the rest of each file.
    const waiting = await Promise.all(Array.from({ length: MAX_UPLOADS_AT_ONCE }, () => slowUpload()));
    expect(waiting).toEqual(Array(MAX_UPLOADS_AT_ONCE).fill("no answer"));
    // The next one is told to try again in a moment instead of being read too.
    expect(await slowUpload()).toBe(503);
  });
});
