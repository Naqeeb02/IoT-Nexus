import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import { parse } from "cookie";
import type { authService } from "./services/auth.js";
import type { monitoring } from "./services/monitor.js";
import { ApiError } from "./errors.js";
import { labKey, labSnapshot } from "./services/lab.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { alertSummary } from "./services/alerts.js";

export function liveFeed(
  auth: ReturnType<typeof authService>,
  monitor: ReturnType<typeof monitoring>,
  db?: PrismaClient,
) {
  const io = new Server({
    path: "/api/socket.io",
    transports: ["websocket"],
    maxHttpBufferSize: 4096,
    allowRequest: (req, done) =>
      done(null, auth.settings.allowsOrigin(req.headers.origin)),
  });
  const subscribers = new Set<(owner?: string | null) => void>();
  io.use(async (socket, next) => {
    try {
      const token = parse(socket.handshake.headers.cookie ?? "").nexus_session;
      const { user } = await auth.authenticate(token);
      socket.data.user = user;
      next();
    } catch (err) {
      next(new Error(err instanceof ApiError ? "unauthorized" : "unavailable"));
    }
  });
  io.on("connection", (socket) => {
    const alerts = socket.handshake.auth?.alerts === true;
    let revision = "";
    const lab = labKey.safeParse(socket.handshake.auth?.lab).data;
    const token = parse(socket.handshake.headers.cookie ?? "").nexus_session;
    let pending = true,
      running = false,
      checkAt = 0;
    const schedule = (owner?: string | null) => {
      const user = socket.data.user;
      if (
        owner === undefined ||
        (!lab && !alerts && user.role === "ADMIN") ||
        user.id === owner
      )
        pending = true;
    };
    subscribers.add(schedule);
    async function flush() {
      if (running || !socket.connected || (!pending && Date.now() < checkAt))
        return;
      running = true;
      const send = pending;
      pending = false;
      try {
        const { user } = await auth.authenticate(token);
        const roleChanged = socket.data.user.role !== user.role;
        socket.data.user = user;
        checkAt = Date.now() + (alerts ? 2000 : 5000);
        if (alerts) {
          if (!db) throw Error("Incident database unavailable");
          const summary = await alertSummary(db, user.id);
          if (socket.connected && revision !== summary.revision) {
            revision = summary.revision;
            socket.emit("alerts:snapshot", summary);
          }
          return;
        }
        if (send || roleChanged || lab) {
          const data =
            lab && db
              ? await labSnapshot(db, user.id, lab)
              : await monitor.snapshot(user);
          if (socket.connected)
            socket.emit(lab ? "lab:snapshot" : "monitor:snapshot", data);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          socket.emit("session:expired");
          socket.disconnect(true);
        } else {
          revision = "";
          socket.emit("monitor:unavailable");
          pending = true;
        }
      } finally {
        running = false;
      }
    }
    const timer = setInterval(() => void flush(), 400);
    socket.on("disconnect", () => {
      clearInterval(timer);
      subscribers.delete(schedule);
    });
    void flush();
  });
  return {
    attach: (server: HttpServer) => io.attach(server),
    close: () => io.close(),
    changed: (owner?: string | null) => {
      for (const notify of subscribers) notify(owner);
    },
  };
}
