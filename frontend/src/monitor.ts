import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import type {
  Snapshot,
  LiveDevice,
  LabKey,
  LabView,
  AlertSummary,
} from "@nexus/shared";
import { api, message, RequestError } from "./api";

export function useMonitor() {
  return useFeed<Snapshot>();
}
export function useLab(key: LabKey) {
  return useFeed<LabView>(key);
}
export function useAlerts() {
  return useFeed<AlertSummary>(undefined, true);
}
function useFeed<T>(lab?: LabKey, alerts = false) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Connecting");
  const [revision, setRevision] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true,
      received = false;
    setError("");
    const expire = () => window.dispatchEvent(new Event("nexus-expired"));
    const socket = io({
      auth: { lab, alerts },
      query: alerts ? { feed: "alerts" } : {},
      path: "/api/socket.io",
      transports: ["websocket"],
      autoConnect: false,
      timeout: 5000,
      reconnectionDelayMax: 4000,
      forceNew: true,
    });
    const clock = alerts
      ? undefined
      : setInterval(() => setNow(Date.now()), 1000);
    let retry: ReturnType<typeof setTimeout> | undefined;
    function reconnect() {
      clearTimeout(retry);
      setStatus("Reconnecting");
      if (!socket.active) retry = setTimeout(() => socket.connect(), 2000);
    }
    socket.on("connect", () => {
      clearTimeout(retry);
      setStatus("Syncing");
      setEpoch((v) => v + 1);
    });
    socket.on(
      alerts ? "alerts:snapshot" : lab ? "lab:snapshot" : "monitor:snapshot",
      (snapshot: T) => {
        received = true;
        setData(snapshot);
        setStatus("Live");
        setNow(Date.now());
        if (alerts || !revision) setError("");
      },
    );
    socket.on("monitor:unavailable", () => setStatus("Feed unavailable"));
    socket.on("session:expired", expire);
    socket.on("disconnect", reconnect);
    socket.on("connect_error", (err) => {
      if (err.message === "unauthorized") {
        clearTimeout(retry);
        return expire();
      }
      reconnect();
    });
    socket.connect();
    const controller = new AbortController();
    api<T>(
      alerts ? "alerts/summary" : lab ? "lab/" + lab : "monitor",
      undefined,
      "GET",
      controller.signal,
    )
      .then((snapshot) => {
        if (active && !received) setData(snapshot);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof RequestError && err.status === 401) expire();
        else if (!received || revision) setError(message(err));
      });
    return () => {
      active = false;
      controller.abort();
      clearTimeout(retry);
      clearInterval(clock);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [revision, lab, alerts]);
  return {
    data,
    error,
    status,
    now,
    epoch,
    retry: () => setRevision((v) => v + 1),
  };
}
export function stale(device: LiveDevice, now: number) {
  if (!device.at) return false;
  const tolerance =
    device.kind === "ACTUATOR"
      ? 10000
      : Math.max(10000, (device.interval ?? 0) * 2000 + 5000);
  return device.status !== "Online" || now - Date.parse(device.at) > tolerance;
}
