import express, { type Express } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
/**
 * Development only. Vite and its plugins are dev dependencies, so they are
 * loaded here at runtime (and Vite reads vite.config.ts itself) rather than
 * imported at the top: the production bundle must not require them.
 */
export async function setupVite(app: Express, server: Server) {
  const { createServer: createViteServer } = await import("vite");
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    configFile: path.resolve(import.meta.dirname, "../..", "vite.config.ts"),
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    if (url.startsWith("/api/")) return next();

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  app.use(express.static(distPath, { setHeaders: (res, filePath) => res.setHeader("Cache-Control", cacheControlFor(filePath)) }));

  // fall through to index.html if the file doesn't exist
  app.use("*", (req, res, next) => {
    // Unknown API paths must 404 rather than receive the SPA shell.
    if (req.originalUrl.startsWith("/api/")) return next();
    res.set("Cache-Control", cacheControlFor("index.html")).sendFile(path.resolve(distPath, "index.html"));
  });
}

/**
 * Built files in /assets have a fingerprint in their name that changes on
 * every build, so browsers may keep them for a year. Everything else
 * (index.html, icons) is re-checked on each visit so a deploy shows at once.
 */
export function cacheControlFor(filePath: string): string {
  const normalised = filePath.split(path.sep).join("/");
  if (/\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|css|woff2?|png|svg|jpg|webp)$/.test(normalised)) {
    return "public, max-age=31536000, immutable";
  }
  return "no-cache";
}
