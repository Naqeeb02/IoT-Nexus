import { createServer } from "node:http";
import { createHash } from "node:crypto";

import mqtt from "mqtt";
import { z } from "zod";
import {
  tankTopics as topics,
  sample,
  grant,
  fresh,
  parseTank,
  stamp,
} from "@nexus/shared";
export function startBridge(url: string, password: string, port = 41883) {
  if (!password || !["127.0.0.1", "localhost"].includes(new URL(url).hostname))
    throw Error("Local broker credentials required");
  const client = mqtt.connect(url, {
    username: "tank",
    password,
    resubscribe: false,
    reconnectPeriod: 1500,
    queueQoSZero: false,
  });
  const sessions = new Map<string, z.infer<typeof grant>>();
  const seen = new Map<string, number>();
  const input = sample.omit({ session: true });
  let ready = false;
  client.on("error", () => {
    ready = false;
  });
  client.on("close", () => {
    ready = false;
  });
  client.on("connect", () =>
    client.subscribe(topics.grant, { qos: 1 }, (err, acks) => {
      ready = !err && acks?.[0]?.qos === 1;
    }),
  );
  client.on("message", (path, data, packet) => {
    if (path !== topics.grant || packet.retain || data.length > 512) return;
    try {
      const g = grant.parse(JSON.parse(data.toString()));
      if (g.expires > Date.now() && g.expires <= Date.now() + 86400000)
        sessions.set(g.digest, g);
    } catch {
      return;
    }
  });
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [id, g] of sessions) if (g.expires <= now) sessions.delete(id);
    for (const [id, at] of seen) if (now - at > 15000) seen.delete(id);
    if (ready && client.connected)
      client.publish(topics.health, JSON.stringify(stamp()));
  }, 2000);
  const server = createServer(async (req, res) => {
    const end = (code: number) => {
      res.writeHead(code);
      res.end();
    };
    if (req.url === "/health" && req.method === "GET") {
      res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ service: "nexus-tank", ready }));
      return;
    }
    if (
      req.url !== "/sample" ||
      req.method !== "POST" ||
      !/^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin ?? "")
    )
      return end(403);
    const key = req.headers.authorization ?? "";
    const g = sessions.get(createHash("sha256").update(key).digest("hex"));
    if (!g || g.expires <= Date.now()) return end(401);
    if (!ready || !client.connected || seen.size >= 2048) return end(503);
    if (Number(req.headers["content-length"] ?? Infinity) > 800)
      return end(413);
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 800) return end(413);
      }
      const data = input.parse(JSON.parse(raw));
      if (!fresh(data.timestamp, 5000) || !parseTank(data.line))
        return end(422);
      if (seen.has(data.id)) return end(409);
      seen.set(data.id, Date.now());
      await client.publishAsync(
        topics.sample,
        JSON.stringify({ ...data, session: g.session }),
        { qos: 1 },
      );
      end(204);
    } catch {
      end(400);
    }
  });
  server.requestTimeout = 5000;
  server.listen(port, "127.0.0.1");
  function stop() {
    clearInterval(timer);
    server.close();
    client.end(true);
  }
  return { server, client, stop };
}
