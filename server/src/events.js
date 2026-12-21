// SSE hub: only broadcasts version numbers, never page HTML.
export function createEventHub({
  heartbeatMs = 20000,
  maxClients = 200,
  maxPerIp = 20,
} = {}) {
  const clients = new Set();
  const byIp = new Map();
  let heartbeat = null;

  function countForIp(ip) {
    return byIp.get(ip) || 0;
  }

  function startHeartbeat() {
    if (heartbeat) return;
    heartbeat = setInterval(() => {
      for (const client of clients) {
        try {
          client.res.write(": ping\n\n");
        } catch {
          // connection errors are handled by the close listener
        }
      }
    }, heartbeatMs);
    if (typeof heartbeat.unref === "function") heartbeat.unref();
  }

  function stopHeartbeatIfIdle() {
    if (clients.size === 0 && heartbeat) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  }

  function remove(client) {
    if (!clients.delete(client)) return;
    const left = countForIp(client.ip) - 1;
    if (left > 0) byIp.set(client.ip, left);
    else byIp.delete(client.ip);
    stopHeartbeatIfIdle();
  }

  return {
    canAdd(ip) {
      return clients.size < maxClients && countForIp(ip) < maxPerIp;
    },

    add(req, res, ip) {
      const client = { res, ip };
      clients.add(client);
      byIp.set(ip, countForIp(ip) + 1);
      startHeartbeat();
      res.on("close", () => remove(client));
      res.on("error", () => remove(client));
      return client;
    },

    broadcast(event) {
      const payload = `event: content-updated\ndata: ${JSON.stringify(event)}\n\n`;
      for (const client of clients) {
        try {
          client.res.write(payload);
        } catch {
          // ignore write failures; close listener cleans up
        }
      }
    },

    closeAll() {
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      for (const client of clients) {
        try {
          client.res.end();
        } catch {
          // already closed
        }
      }
      clients.clear();
      byIp.clear();
    },

    get size() {
      return clients.size;
    },
  };
}
