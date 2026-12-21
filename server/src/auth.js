import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";

const SESSION_IDLE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const SESSION_ABS_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const SESSION_TOUCH_INTERVAL_MS = 60 * 1000;

const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000; // 15 minutes

const PROD_COOKIE_NAME = "__Host-fl_session";
const DEV_COOKIE_NAME = "fl_session";

// OWASP recommended Argon2id parameters, ~19 MiB memory (safe under 192 MB heap limit)
export const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plainPassword) {
  return argon2Hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash, plainPassword) {
  if (!passwordHash || typeof plainPassword !== "string" || !plainPassword) {
    return false;
  }
  try {
    return await argon2Verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

export function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function randomToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function loadPasswordHashFromEnvOrFile({ dataDir, authFile } = {}) {
  if (process.env.FL_PASSWORD_HASH) {
    return process.env.FL_PASSWORD_HASH.trim();
  }
  const target =
    authFile ||
    process.env.AUTH_FILE ||
    (dataDir ? path.join(dataDir, "auth.json") : "");
  if (!target) return "";
  try {
    const raw = fs.readFileSync(target, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed?.passwordHash === "string"
      ? parsed.passwordHash.trim()
      : "";
  } catch {
    return "";
  }
}

export function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isSecureRequest(req) {
  if (req.headers["x-forwarded-proto"] === "https" || req.protocol === "https") {
    return true;
  }
  const host = String(req.hostname || "").toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  return process.env.NODE_ENV === "production" && !isLocal;
}

export function buildSessionCookie(token, isSecure) {
  const name = isSecure ? PROD_COOKIE_NAME : DEV_COOKIE_NAME;
  const attrs = [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (isSecure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearSessionCookies(isSecure) {
  const cookies = [
    `${DEV_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  ];
  if (isSecure) {
    cookies.unshift(
      `${PROD_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
    );
  }
  return cookies;
}

function readSessionTokenFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  const secure = isSecureRequest(req);
  if (secure) {
    return cookies[PROD_COOKIE_NAME] || "";
  }
  return cookies[PROD_COOKIE_NAME] || cookies[DEV_COOKIE_NAME] || "";
}

function safeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAllowedOrigin(originStr, { allowLocalhost = true } = {}) {
  if (!originStr || typeof originStr !== "string") return false;
  try {
    const u = new URL(originStr);
    const origin = u.origin.toLowerCase();
    if (
      origin === "https://frostedleaves.com" ||
      origin === "https://www.frostedleaves.com"
    ) {
      return true;
    }
    if (
      allowLocalhost &&
      (u.protocol === "http:" || u.protocol === "https:") &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function verifyWriteOrigin(req, { allowLocalhost = true } = {}) {
  const origin = req.headers.origin;
  if (origin) {
    return isAllowedOrigin(origin, { allowLocalhost });
  }
  const referer = req.headers.referer;
  if (referer) {
    return isAllowedOrigin(referer, { allowLocalhost });
  }
  return false;
}

export function createAuthService(db, { getPasswordHash, now = () => Date.now() } = {}) {
  function pruneExpiredSessions(nowMs) {
    const nowIso = new Date(nowMs).toISOString();
    const idleCutoffIso = new Date(nowMs - SESSION_IDLE_MS).toISOString();
    db.prepare(
      "DELETE FROM sessions WHERE expires_at <= ? OR last_seen_at <= ?"
    ).run(nowIso, idleCutoffIso);
  }

  function createSession() {
    const nowMs = now();
    pruneExpiredSessions(nowMs);
    const token = randomToken();
    const csrfToken = randomToken();
    const tokenHash = sha256Hex(token);
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + SESSION_ABS_MS).toISOString();

    db.prepare(
      `INSERT INTO sessions (token_hash, csrf_token, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(tokenHash, csrfToken, nowIso, nowIso, expiresIso);

    return { token, csrfToken };
  }

  function getSessionFromRequest(req) {
    const token = readSessionTokenFromRequest(req);
    if (!token) return null;
    const tokenHash = sha256Hex(token);
    const row = db
      .prepare(
        "SELECT token_hash, csrf_token, created_at, last_seen_at, expires_at FROM sessions WHERE token_hash = ?"
      )
      .get(tokenHash);
    if (!row) return null;

    const nowMs = now();
    const expiresMs = Date.parse(row.expires_at);
    const lastSeenMs = Date.parse(row.last_seen_at);
    if (
      !Number.isFinite(expiresMs) ||
      !Number.isFinite(lastSeenMs) ||
      nowMs >= expiresMs ||
      nowMs - lastSeenMs >= SESSION_IDLE_MS
    ) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
      return null;
    }

    if (nowMs - lastSeenMs >= SESSION_TOUCH_INTERVAL_MS) {
      db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(
        new Date(nowMs).toISOString(),
        tokenHash
      );
    }

    return {
      tokenHash: row.token_hash,
      csrfToken: row.csrf_token,
    };
  }

  function destroySessionFromRequest(req) {
    const token = readSessionTokenFromRequest(req);
    if (!token) return;
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256Hex(token));
  }

  function checkRateLimit(ip) {
    const nowMs = now();
    const row = db
      .prepare("SELECT failures, locked_until FROM login_attempts WHERE ip = ?")
      .get(ip);
    if (!row) return { locked: false, retryAfterSec: 0 };

    if (row.locked_until) {
      const lockedUntilMs = Date.parse(row.locked_until);
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
        return {
          locked: true,
          retryAfterSec: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
        };
      }
      // Lock window expired — reset counter
      db.prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
    }
    return { locked: false, retryAfterSec: 0 };
  }

  function recordLoginFailure(ip) {
    const nowMs = now();
    const row = db
      .prepare("SELECT failures FROM login_attempts WHERE ip = ?")
      .get(ip);
    const failures = (row ? row.failures : 0) + 1;
    const lockedUntil =
      failures >= MAX_LOGIN_FAILURES
        ? new Date(nowMs + LOGIN_LOCK_MS).toISOString()
        : null;
    db.prepare(
      `INSERT INTO login_attempts (ip, failures, locked_until)
       VALUES (?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET
         failures = excluded.failures,
         locked_until = excluded.locked_until`
    ).run(ip, failures, lockedUntil);
    return { failures, lockedUntil };
  }

  function clearLoginFailures(ip) {
    db.prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
  }

  async function authenticatePassword(plainPassword) {
    const configuredHash =
      typeof getPasswordHash === "function" ? getPasswordHash() : "";
    if (!configuredHash) {
      return { configured: false, valid: false };
    }
    const valid = await verifyPassword(configuredHash, plainPassword);
    return { configured: true, valid };
  }

  function verifyCsrf(session, headerToken) {
    if (!session || typeof headerToken !== "string") return false;
    return safeEqualStrings(session.csrfToken, headerToken);
  }

  return {
    createSession,
    getSessionFromRequest,
    destroySessionFromRequest,
    checkRateLimit,
    recordLoginFailure,
    clearLoginFailures,
    authenticatePassword,
    verifyCsrf,
  };
}
