import Fastify from "fastify";
import { getContentVersion } from "./db.js";
import { readContent } from "./content.js";
import { createEventHub } from "./events.js";

export function buildApp({ db, logger = false, heartbeatMs } = {}) {
  const app = Fastify({ logger, trustProxy: "127.0.0.1" });
  const hub = createEventHub(heartbeatMs ? { heartbeatMs } : {});

  app.decorate("db", db);
  app.decorate("hub", hub);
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

  return app;
}
