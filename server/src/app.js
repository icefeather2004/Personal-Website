import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import { getContentVersion } from "./db.js";
import { readContent } from "./content.js";
import { createEventHub } from "./events.js";
import {
  createAuthService,
  loadPasswordHashFromEnvOrFile,
} from "./auth.js";
import { registerAuthAndAdminRoutes } from "./admin.js";

const STATIC_MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

const SAFE_UPLOAD_FILE_RE = /^[a-zA-Z0-9._-]+\.(?:webp|png|jpe?g|gif)$/;

export function buildApp({
  db,
  logger = false,
  heartbeatMs,
  dataDir = "",
  uploadsDir = "",
  authFile = "",
  passwordHash = "",
  getPasswordHash,
  allowLocalhostOrigin = process.env.NODE_ENV !== "production",
  publicDir = "",
  now,
} = {}) {
  const app = Fastify({
    logger,
    trustProxy: "127.0.0.1",
    bodyLimit: 1024 * 1024, // 1 MB default for JSON payloads
  });
  const hub = createEventHub(heartbeatMs ? { heartbeatMs } : {});

  const resolvedUploadsDir =
    uploadsDir || (dataDir ? path.join(dataDir, "uploads") : "");

  const resolvePasswordHash =
    typeof getPasswordHash === "function"
      ? getPasswordHash
      : () =>
          passwordHash ||
          loadPasswordHashFromEnvOrFile({ dataDir, authFile });

  const auth = createAuthService(db, {
    getPasswordHash: resolvePasswordHash,
    ...(now ? { now } : {}),
  });

  // Tolerant JSON parser: empty body with application/json becomes {}
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string", bodyLimit: 1024 * 1024 },
    (req, body, done) => {
      if (!body || !body.trim()) {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(body));
      } catch {
        const err = new Error("JSON 格式错误");
        err.statusCode = 400;
        done(err, undefined);
      }
    }
  );

  // Raw buffer parser for multipart uploads (6 MB ceiling, 5 MB file limit enforced inside)
  app.addContentTypeParser(
    "multipart/form-data",
    { parseAs: "buffer", bodyLimit: 6 * 1024 * 1024 },
    (req, body, done) => {
      done(null, body);
    }
  );

  app.setErrorHandler((err, req, reply) => {
    const status = Number(err.statusCode) || 500;
    if (status === 413 || err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return reply
        .code(413)
        .send({ error: "payload_too_large", message: "请求或文件体积超出上限" });
    }
    if (status >= 400 && status < 500) {
      return reply.code(status).send({
        error: err.field ? "validation_error" : "bad_request",
        ...(err.field ? { field: err.field } : {}),
        message: err.message || "请求参数无效",
      });
    }
    req.log.error(err);
    return reply
      .code(500)
      .send({ error: "internal_error", message: "服务器内部错误" });
  });

  app.decorate("db", db);
  app.decorate("hub", hub);
  app.decorate("auth", auth);
  app.addHook("onClose", async () => hub.closeAll());

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/content", async (req, reply) => {
    const content = readContent(db);
    const etag = `"v${content.version}"`;
    reply.header("Cache-Control", "no-cache");
    reply.header("ETag", etag);
    if (req.headers["if-none-match"] === etag) {
      return reply.code(304).send();
    }
    return content;
  });

  // SSE: clients only receive a version bump and then re-fetch /api/content.
  app.get("/api/events", (req, reply) => {
    const ip = req.ip;
    if (!hub.canAdd(ip)) {
      return reply
        .code(503)
        .header("Retry-After", "30")
        .send({ error: "too_many_connections" });
    }

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    hub.add(req.raw, res, ip);
    res.write("retry: 3000\n\n");
    res.write(
      `event: hello\ndata: ${JSON.stringify({ version: getContentVersion(db) })}\n\n`
    );
  });

  registerAuthAndAdminRoutes(app, {
    db,
    hub,
    auth,
    uploadsDir: resolvedUploadsDir,
    allowLocalhostOrigin,
  });

  // Serve /uploads/:file (in prod Nginx serves /uploads/ directly; used in local dev)
  if (resolvedUploadsDir) {
    app.get("/uploads/:file", async (req, reply) => {
      const file = String(req.params.file || "");
      if (!SAFE_UPLOAD_FILE_RE.test(file)) {
        return reply.code(404).send({ error: "not_found" });
      }
      const abs = path.resolve(resolvedUploadsDir, file);
      const root = path.resolve(resolvedUploadsDir);
      if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs)) {
        return reply.code(404).send({ error: "not_found" });
      }
      const ext = path.extname(file).toLowerCase();
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Cache-Control", "public, max-age=2592000, immutable");
      reply.type(STATIC_MIME[ext] || "application/octet-stream");
      return fs.createReadStream(abs);
    });
  }

  // Optional local-dev static serving for public/ so http://127.0.0.1:8788 works same-origin
  if (publicDir) {
    const absPublic = path.resolve(publicDir);
    app.get("/*", async (req, reply) => {
      const rawPath = (req.url.split("?")[0] || "/").replace(/\/+$/, "") || "/";
      if (rawPath.startsWith("/api/") || rawPath.startsWith("/uploads/")) {
        return reply.code(404).send({ error: "not_found" });
      }
      let rel = "";
      try {
        rel = decodeURIComponent(rawPath === "/" ? "/index.html" : rawPath);
      } catch {
        return reply.code(400).send({ error: "bad_path" });
      }
      const candidate = path.resolve(absPublic, "." + rel);
      if (
        candidate !== absPublic &&
        !candidate.startsWith(absPublic + path.sep)
      ) {
        return reply.code(404).send({ error: "not_found" });
      }
      let target = candidate;
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        target = path.join(target, "index.html");
      }
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        return reply.code(404).send({ error: "not_found" });
      }
      const ext = path.extname(target).toLowerCase();
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
      const isAdminPage = path.basename(target).toLowerCase() === "admin.html";
      if (ext === ".html") {
        const frameAncestors = isAdminPage ? "'none'" : "'self'";
        reply.header(
          "Content-Security-Policy",
          `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors ${frameAncestors}; form-action 'self'`
        );
      }
      if (isAdminPage) {
        reply.header("X-Robots-Tag", "noindex, nofollow");
      }
      reply.type(STATIC_MIME[ext] || "application/octet-stream");
      return fs.createReadStream(target);
    });
  }

  return app;
}
