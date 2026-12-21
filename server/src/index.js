import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";
import { buildApp } from "./app.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(here, "..", "data");
const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "site.db");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8788);
const isProd = process.env.NODE_ENV === "production";
const publicDir =
  !isProd && process.env.SERVE_STATIC !== "0"
    ? path.join(here, "..", "..", "public")
    : "";

const db = openDb(dbPath);
const app = buildApp({
  db,
  dataDir,
  publicDir,
  allowLocalhostOrigin: !isProd,
  logger:
    process.env.LOG_LEVEL === "silent"
      ? false
      : { level: process.env.LOG_LEVEL || "info" },
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, "shutting down");
  try {
    await app.close();
    db.close();
  } finally {
    process.exit(0);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

try {
  await app.listen({ host, port });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
