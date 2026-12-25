import crypto from "node:crypto";
import { bumpContentVersion } from "./db.js";
import {
  exportAllData,
  parseJson,
  readProfile,
  rowToPost,
  rowToWork,
} from "./content.js";
import {
  ValidationError,
  normalizePost,
  normalizeProfile,
  normalizeWork,
} from "./sanitize.js";
import {
  buildClearSessionCookies,
  buildSessionCookie,
  isSecureRequest,
  verifyWriteOrigin,
} from "./auth.js";
import { parseMultipartUpload, processAndSaveImage } from "./uploads.js";

const MAX_REVISIONS_PER_ENTITY = 30;

function monotonicIso(previousIso) {
  const nowMs = Date.now();
  if (!previousIso) return new Date(nowMs).toISOString();
  const prevMs = Date.parse(previousIso);
  if (Number.isFinite(prevMs) && nowMs <= prevMs) {
    return new Date(prevMs + 1).toISOString();
  }
  return new Date(nowMs).toISOString();
}

function recordRevision(db, entityType, entityId, dataJson, createdAt) {
  db.prepare(
    "INSERT INTO revisions (entity_type, entity_id, data, created_at) VALUES (?, ?, ?, ?)"
  ).run(entityType, entityId, dataJson, createdAt);

  db.prepare(
    `DELETE FROM revisions
     WHERE entity_type = ? AND entity_id = ?
       AND id NOT IN (
         SELECT id FROM revisions
         WHERE entity_type = ? AND entity_id = ?
         ORDER BY id DESC
         LIMIT ?
       )`
  ).run(
    entityType,
    entityId,
    entityType,
    entityId,
    MAX_REVISIONS_PER_ENTITY
  );
}

export function registerAuthAndAdminRoutes(
  app,
  { db, hub, auth, uploadsDir, allowLocalhostOrigin = true }
) {
  // Unified security guard for all /api/auth/* and /api/admin/* endpoints
  app.addHook("preHandler", async (req, reply) => {
    const urlPath = req.routeOptions?.url || req.url.split("?")[0];
    const isAuthRoute = urlPath.startsWith("/api/auth/");
    const isAdminRoute = urlPath.startsWith("/api/admin/");
    if (!isAuthRoute && !isAdminRoute) return;

    reply.header("Cache-Control", "no-store");
    reply.header("X-Robots-Tag", "noindex, nofollow");

    const isWrite = req.method !== "GET" && req.method !== "HEAD";

    if (isWrite) {
      if (!verifyWriteOrigin(req, { allowLocalhost: allowLocalhostOrigin })) {
        return reply
          .code(403)
          .send({ error: "invalid_origin", message: "请求来源不被允许" });
      }

      const ct = String(req.headers["content-type"] || "").toLowerCase();
      if (urlPath === "/api/admin/uploads") {
        if (!ct.startsWith("multipart/form-data")) {
          return reply.code(415).send({
            error: "unsupported_media_type",
            message: "上传接口需要 multipart/form-data",
          });
        }
      } else if (!ct.startsWith("application/json")) {
        return reply.code(415).send({
          error: "unsupported_media_type",
          message: "写接口需要 Content-Type: application/json",
        });
      }
    }

    // Public auth endpoints that do not require an existing session
    if (urlPath === "/api/auth/login" || urlPath === "/api/auth/me") {
      return;
    }

    // Everything else (/api/auth/logout and all /api/admin/*) requires a valid session
    const session = auth.getSessionFromRequest(req);
    if (!session) {
      return reply
        .code(401)
        .send({ error: "unauthorized", message: "请先登录" });
    }
    req.adminSession = session;

    if (isWrite) {
      const csrfHeader = req.headers["x-csrf-token"];
      if (!auth.verifyCsrf(session, csrfHeader)) {
        return reply
          .code(403)
          .send({ error: "invalid_csrf", message: "CSRF 校验未通过" });
      }
    }
  });

  /* ---------- Auth endpoints ---------- */

  app.get("/api/auth/me", async (req) => {
    const session = auth.getSessionFromRequest(req);
    if (!session) {
      return { authenticated: false };
    }
    return {
      authenticated: true,
      csrfToken: session.csrfToken,
    };
  });

  app.post("/api/auth/login", async (req, reply) => {
    const ip = req.ip || "unknown";
    const limit = auth.checkRateLimit(ip);
    if (limit.locked) {
      return reply
        .code(429)
        .header("Retry-After", String(limit.retryAfterSec))
        .send({
          error: "too_many_attempts",
          message: "登录尝试过多，请 15 分钟后再试",
        });
    }

    const password =
      req.body && typeof req.body.password === "string" ? req.body.password : "";
    const result = await auth.authenticatePassword(password);
    if (!result.configured) {
      req.log.error("admin password hash is not configured");
      return reply
        .code(503)
        .send({ error: "auth_unconfigured", message: "管理员密码尚未配置" });
    }

    if (!result.valid) {
      const failure = auth.recordLoginFailure(ip);
      req.log.warn({ ip, failures: failure.failures }, "admin login failed");
      return reply
        .code(401)
        .send({ error: "invalid_credentials", message: "密码错误" });
    }

    auth.clearLoginFailures(ip);
    const session = auth.createSession();
    const secure = isSecureRequest(req);
    reply.header("Set-Cookie", buildSessionCookie(session.token, secure));
    return {
      authenticated: true,
      csrfToken: session.csrfToken,
    };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    auth.destroySessionFromRequest(req);
    const secure = isSecureRequest(req);
    reply.header("Set-Cookie", buildClearSessionCookies(secure));
    return { ok: true };
  });

  /* ---------- Profile CRUD ---------- */

  const saveProfileTx = db.transaction((body) => {
    const current = db
      .prepare("SELECT data, updated_at FROM profile WHERE id = 1")
      .get();

    const baseUpdatedAt =
      body.baseUpdatedAt === undefined ? null : body.baseUpdatedAt;

    if (current) {
      if (!baseUpdatedAt || baseUpdatedAt !== current.updated_at) {
        return { conflict: true };
      }
    } else if (baseUpdatedAt !== null && baseUpdatedAt !== "") {
      return { conflict: true };
    }

    const normalized = normalizeProfile(body);
    const updatedAt = monotonicIso(current ? current.updated_at : null);

    if (current) {
      recordRevision(
        db,
        "profile",
        "1",
        JSON.stringify({
          ...parseJson(current.data, {}),
          updatedAt: current.updated_at,
        }),
        updatedAt
      );
    }

    db.prepare(
      `INSERT INTO profile (id, data, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         data = excluded.data,
         updated_at = excluded.updated_at`
    ).run(JSON.stringify(normalized), updatedAt);

    const version = bumpContentVersion(db);
    return {
      conflict: false,
      version,
      profile: { ...normalized, updatedAt },
    };
  });

  app.put("/api/admin/profile", async (req, reply) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const outcome = saveProfileTx(body);
    if (outcome.conflict) {
      return reply.code(409).send({
        error: "conflict",
        message: "站点资料已在其他窗口修改，请刷新页面后重试",
        current: readProfile(db),
      });
    }
    hub.broadcast({ type: "content-updated", version: outcome.version });
    return {
      version: outcome.version,
      profile: outcome.profile,
    };
  });

  /* ---------- Works CRUD ---------- */

  const createWorkTx = db.transaction((body) => {
    const normalized = normalizeWork(body);
    const duplicate = db
      .prepare("SELECT id FROM works WHERE slug = ?")
      .get(normalized.slug);
    if (duplicate) {
      throw new ValidationError("该作品标识 (slug) 已被占用", "slug");
    }

    let sortOrder = normalized.sortOrder;
    if (body.sortOrder === undefined || body.sortOrder === null || body.sortOrder === "") {
      const maxRow = db
        .prepare("SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM works")
        .get();
      sortOrder = Number(maxRow?.maxOrder ?? -1) + 1;
    }

    const id = `w_${crypto.randomBytes(8).toString("hex")}`;
    const nowIso = new Date().toISOString();
    const dataJson = JSON.stringify(normalized.data);

    db.prepare(
      `INSERT INTO works (id, slug, title, sort_order, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, normalized.slug, normalized.title, sortOrder, dataJson, nowIso, nowIso);

    const version = bumpContentVersion(db);
    const row = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works WHERE id = ?"
      )
      .get(id);
    return { version, work: rowToWork(row) };
  });

  app.post("/api/admin/works", async (req, reply) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = createWorkTx(body);
    hub.broadcast({ type: "content-updated", version: result.version });
    return reply.code(201).send(result);
  });

  const updateWorkTx = db.transaction((id, body) => {
    const existing = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works WHERE id = ?"
      )
      .get(id);
    if (!existing) {
      return { notFound: true };
    }

    if (!body.baseUpdatedAt || body.baseUpdatedAt !== existing.updated_at) {
      return { conflict: true, current: rowToWork(existing) };
    }

    const mergedInput = {
      ...body,
      sortOrder:
        body.sortOrder !== undefined && body.sortOrder !== null && body.sortOrder !== ""
          ? body.sortOrder
          : existing.sort_order,
    };
    const normalized = normalizeWork(mergedInput);

    const slugClash = db
      .prepare("SELECT id FROM works WHERE slug = ? AND id != ?")
      .get(normalized.slug, id);
    if (slugClash) {
      throw new ValidationError("该作品标识 (slug) 已被其他作品占用", "slug");
    }

    const updatedAt = monotonicIso(existing.updated_at);
    recordRevision(
      db,
      "work",
      id,
      JSON.stringify(rowToWork(existing)),
      updatedAt
    );

    db.prepare(
      `UPDATE works
       SET slug = ?, title = ?, sort_order = ?, data = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      normalized.slug,
      normalized.title,
      normalized.sortOrder,
      JSON.stringify(normalized.data),
      updatedAt,
      id
    );

    const version = bumpContentVersion(db);
    const updatedRow = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works WHERE id = ?"
      )
      .get(id);

    return {
      version,
      work: rowToWork(updatedRow),
    };
  });

  app.put("/api/admin/works/:id", async (req, reply) => {
    const id = String(req.params.id || "").trim();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const outcome = updateWorkTx(id, body);
    if (outcome.notFound) {
      return reply.code(404).send({ error: "not_found", message: "作品不存在" });
    }
    if (outcome.conflict) {
      return reply.code(409).send({
        error: "conflict",
        message: "该作品已在其他窗口修改，请刷新后重试",
        current: outcome.current,
      });
    }
    hub.broadcast({ type: "content-updated", version: outcome.version });
    return {
      version: outcome.version,
      work: outcome.work,
    };
  });

  const deleteWorkTx = db.transaction((id, body) => {
    const existing = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM works WHERE id = ?"
      )
      .get(id);
    if (!existing) {
      return { notFound: true };
    }

    if (
      body &&
      typeof body.baseUpdatedAt === "string" &&
      body.baseUpdatedAt &&
      body.baseUpdatedAt !== existing.updated_at
    ) {
      return { conflict: true, current: rowToWork(existing) };
    }

    recordRevision(
      db,
      "work",
      id,
      JSON.stringify(rowToWork(existing)),
      new Date().toISOString()
    );
    db.prepare("DELETE FROM works WHERE id = ?").run(id);
    const version = bumpContentVersion(db);
    return { version };
  });

  app.delete("/api/admin/works/:id", async (req, reply) => {
    const id = String(req.params.id || "").trim();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const outcome = deleteWorkTx(id, body);
    if (outcome.notFound) {
      return reply.code(404).send({ error: "not_found", message: "作品不存在" });
    }
    if (outcome.conflict) {
      return reply.code(409).send({
        error: "conflict",
        message: "该作品已在其他窗口修改，请刷新后重试",
        current: outcome.current,
      });
    }
    hub.broadcast({ type: "content-updated", version: outcome.version });
    return { ok: true, version: outcome.version };
  });

  /* ---------- Posts CRUD ---------- */

  const createPostTx = db.transaction((body) => {
    const normalized = normalizePost(body);
    const duplicate = db
      .prepare("SELECT id FROM posts WHERE slug = ?")
      .get(normalized.slug);
    if (duplicate) {
      throw new ValidationError("该帖子标识 (slug) 已被占用", "slug");
    }

    let sortOrder = normalized.sortOrder;
    if (
      body.sortOrder === undefined ||
      body.sortOrder === null ||
      body.sortOrder === ""
    ) {
      const minRow = db
        .prepare("SELECT COALESCE(MIN(sort_order), 1) AS minOrder FROM posts")
        .get();
      sortOrder = Number(minRow?.minOrder ?? 1) - 1;
    }

    const id = `p_${crypto.randomBytes(8).toString("hex")}`;
    const nowIso = new Date().toISOString();
    const dataJson = JSON.stringify(normalized.data);

    db.prepare(
      `INSERT INTO posts (id, slug, title, sort_order, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, normalized.slug, normalized.title, sortOrder, dataJson, nowIso, nowIso);

    const version = bumpContentVersion(db);
    const row = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM posts WHERE id = ?"
      )
      .get(id);
    return { version, post: rowToPost(row) };
  });

  app.post("/api/admin/posts", async (req, reply) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = createPostTx(body);
    hub.broadcast({ type: "content-updated", version: result.version });
    return reply.code(201).send(result);
  });

  const updatePostTx = db.transaction((id, body) => {
    const existing = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM posts WHERE id = ?"
      )
      .get(id);
    if (!existing) {
      return { notFound: true };
    }

    if (!body.baseUpdatedAt || body.baseUpdatedAt !== existing.updated_at) {
      return { conflict: true, current: rowToPost(existing) };
    }

    const mergedInput = {
      ...body,
      sortOrder:
        body.sortOrder !== undefined &&
        body.sortOrder !== null &&
        body.sortOrder !== ""
          ? body.sortOrder
          : existing.sort_order,
    };
    const normalized = normalizePost(mergedInput);

    const slugClash = db
      .prepare("SELECT id FROM posts WHERE slug = ? AND id != ?")
      .get(normalized.slug, id);
    if (slugClash) {
      throw new ValidationError("该帖子标识 (slug) 已被其他帖子占用", "slug");
    }

    const updatedAt = monotonicIso(existing.updated_at);
    recordRevision(
      db,
      "post",
      id,
      JSON.stringify(rowToPost(existing)),
      updatedAt
    );

    db.prepare(
      `UPDATE posts
       SET slug = ?, title = ?, sort_order = ?, data = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      normalized.slug,
      normalized.title,
      normalized.sortOrder,
      JSON.stringify(normalized.data),
      updatedAt,
      id
    );

    const version = bumpContentVersion(db);
    const updatedRow = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM posts WHERE id = ?"
      )
      .get(id);

    return {
      version,
      post: rowToPost(updatedRow),
    };
  });

  app.put("/api/admin/posts/:id", async (req, reply) => {
    const id = String(req.params.id || "").trim();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const outcome = updatePostTx(id, body);
    if (outcome.notFound) {
      return reply.code(404).send({ error: "not_found", message: "帖子不存在" });
    }
    if (outcome.conflict) {
      return reply.code(409).send({
        error: "conflict",
        message: "该帖子已在其他窗口修改，请刷新后重试",
        current: outcome.current,
      });
    }
    hub.broadcast({ type: "content-updated", version: outcome.version });
    return {
      version: outcome.version,
      post: outcome.post,
    };
  });

  const deletePostTx = db.transaction((id, body) => {
    const existing = db
      .prepare(
        "SELECT id, slug, title, sort_order, data, created_at, updated_at FROM posts WHERE id = ?"
      )
      .get(id);
    if (!existing) {
      return { notFound: true };
    }

    if (
      body &&
      typeof body.baseUpdatedAt === "string" &&
      body.baseUpdatedAt &&
      body.baseUpdatedAt !== existing.updated_at
    ) {
      return { conflict: true, current: rowToPost(existing) };
    }

    recordRevision(
      db,
      "post",
      id,
      JSON.stringify(rowToPost(existing)),
      new Date().toISOString()
    );
    db.prepare("DELETE FROM posts WHERE id = ?").run(id);
    const version = bumpContentVersion(db);
    return { version };
  });

  app.delete("/api/admin/posts/:id", async (req, reply) => {
    const id = String(req.params.id || "").trim();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const outcome = deletePostTx(id, body);
    if (outcome.notFound) {
      return reply.code(404).send({ error: "not_found", message: "帖子不存在" });
    }
    if (outcome.conflict) {
      return reply.code(409).send({
        error: "conflict",
        message: "该帖子已在其他窗口修改，请刷新后重试",
        current: outcome.current,
      });
    }
    hub.broadcast({ type: "content-updated", version: outcome.version });
    return { ok: true, version: outcome.version };
  });

  /* ---------- Uploads ---------- */

  app.post("/api/admin/uploads", async (req, reply) => {
    const contentType = String(req.headers["content-type"] || "");
    const { buffer, alt } = await parseMultipartUpload(req.body, contentType);
    const media = await processAndSaveImage(db, {
      buffer,
      uploadsDir,
      alt,
    });
    return reply.code(201).send(media);
  });

  /* ---------- Revisions & Export ---------- */

  app.get("/api/admin/revisions", async (req) => {
    const query = req.query || {};
    const entityType = typeof query.entityType === "string" ? query.entityType : "";
    const entityId = typeof query.entityId === "string" ? query.entityId : "";
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(String(query.limit || "20"), 10) || 20)
    );

    let rows;
    if (entityType && entityId) {
      rows = db
        .prepare(
          `SELECT id, entity_type, entity_id, data, created_at
           FROM revisions
           WHERE entity_type = ? AND entity_id = ?
           ORDER BY id DESC
           LIMIT ?`
        )
        .all(entityType, entityId, limit);
    } else {
      rows = db
        .prepare(
          `SELECT id, entity_type, entity_id, data, created_at
           FROM revisions
           ORDER BY id DESC
           LIMIT ?`
        )
        .all(limit);
    }

    return {
      revisions: rows.map((r) => ({
        id: r.id,
        entityType: r.entity_type,
        entityId: r.entity_id,
        createdAt: r.created_at,
        data: parseJson(r.data, null),
      })),
    };
  });

  app.get("/api/admin/export", async () => {
    return exportAllData(db);
  });
}
