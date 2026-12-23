import mqtt from "mqtt";
import { Engine, type Runtime } from "./engine.js";
import {
  acknowledgement,
  command,
  decode,
  fresh,
  heartbeatMs,
  mqttOptions,
  offlineMs,
  parseTopic,
  stamp,
  syncTopics,
  snapshot,
  telemetry,
  deviceEvent,
  topic,
  topics,
  requestSchema,
  type VirtualDevice,
} from "@nexus/shared";

export function startSimulator(
  url: string,
  password?: string,
  automatic = true,
) {
  const engine = new Engine();
  const client = mqtt.connect(url, mqttOptions("simulator", password));
  const devices = new Map<string, VirtualDevice>();
  const replies = new Map<string, { expires: number; body: string }>();
  const deliveries = new Set<ReturnType<typeof setTimeout>>();
  function cancelDeliveries() {
    for (const timer of deliveries) clearTimeout(timer);
    deliveries.clear();
  }
  let pending = "",
    lastSync = 0;
  function publish(path: string, body: string) {
    if (client.connected) client.publish(path, body, { qos: 1, retain: false });
  }
  function request() {
    if (!client.connected) return;
    const msg = stamp();
    pending = msg.id;
    publish(syncTopics.request, JSON.stringify(msg));
  }
  function deliver(runtime: Runtime, send: () => void) {
    const delay = runtime.delay();
    if (delay === null) return;
    const version = runtime.version;
    if (!delay) return send();
    const timer = setTimeout(() => {
      deliveries.delete(timer);
      if (
        client.connected &&
        runtime.version === version &&
        engine.devices.get(runtime.d.deviceId) === runtime
      )
        send();
    }, delay).unref();
    deliveries.add(timer);
  }
  function beat(d: VirtualDevice, online = true) {
    const runtime = engine.devices.get(d.deviceId);
    if (!runtime) return;
    const body = JSON.stringify({
      ...stamp(),
      online: online && !runtime.failed,
      report: runtime.state,
    });
    if (!online) return publish(topic(d, "status"), body);
    deliver(runtime, () => publish(topic(d, "status"), body));
  }
  client.on("error", (err) => console.error("MQTT", err.name));
  client.on("close", () => {
    cancelDeliveries();
    engine.devices.clear();
    devices.clear();
    pending = "";
  });
  client.on("connect", () => {
    client.subscribe(
      [topics.request, syncTopics.snapshot, "nexus/+/+/command"],
      { qos: 1 },
      (err) => {
        if (!err) request();
      },
    );
  });
  client.on("message", (path, payload, packet) => {
    if (
      packet.retain ||
      (path !== syncTopics.snapshot && payload.length > 8192)
    )
      return;
    const raw = payload.toString();
    if (path === topics.request) {
      const req = decode(requestSchema, raw);
      if (req)
        publish(
          topics.response,
          JSON.stringify({ id: req.id, service: "simulator" }),
        );
      return;
    }
    if (path === syncTopics.snapshot) {
      const next = decode(snapshot, raw);
      if (
        !next ||
        next.requestId !== pending ||
        !fresh(next.timestamp, offlineMs)
      )
        return;
      pending = "";
      lastSync = Date.now();
      engine.sync(next.devices, lastSync);
      devices.clear();
      for (const d of next.devices) {
        devices.set(d.deviceId, d);
        beat(d);
      }
      return;
    }
    const target = parseTopic(path);
    if (target?.channel !== "command") return;
    const d = devices.get(target.deviceId);
    const msg = decode(command, raw);
    if (
      !d ||
      target.userId !== d.userId ||
      !msg ||
      d.settings.lab?.paused ||
      msg.generation !== d.generation ||
      !fresh(msg.timestamp) ||
      Date.parse(msg.expiresAt) <= Date.now()
    )
      return;
    const runtime = engine.devices.get(d.deviceId);
    if (!runtime) return;
    deliver(runtime, () => {
      if (Date.parse(msg.expiresAt) <= Date.now()) return;
      const key = path + msg.id;
      let reply = replies.get(key);
      if (!reply) {
        const scan =
          msg.action === "SCAN" &&
          d.type === "rfid" &&
          !!msg.tag &&
          !runtime.failed;
        if (scan) {
          runtime.state.value = msg.tag!;
          const event = deviceEvent.parse({
            ...stamp(),
            generation: d.generation,
            event: "rfid",
            value: msg.tag,
          });
          deliver(runtime, () =>
            publish(topic(d, "telemetry"), JSON.stringify(event)),
          );
        }
        const success =
          msg.action === "SCAN"
            ? scan
            : msg.action === "PING"
              ? !runtime.failed
              : runtime.execute(msg.state ?? "");
        const ack = acknowledgement.parse({
          ...stamp(),
          commandId: msg.id,
          outcome: success ? "SUCCESS" : "FAILURE",
          detail: !success
            ? "Device failed or incompatible state"
            : msg.action === "PING"
              ? "PONG"
              : String(runtime.state.value),
        });
        reply = {
          expires: Date.parse(msg.expiresAt),
          body: JSON.stringify(ack),
        };
        replies.set(key, reply);
        if (msg.action === "SET_STATE" || scan) beat(d);
      }
      const body = reply.body;
      deliver(runtime, () => publish(topic(d, "ack"), body));
    });
  });
  const clock = setInterval(() => {
    if (!automatic || !client.connected || Date.now() - lastSync >= offlineMs)
      return;
    engine.step(Date.now(), (runtime, item) => {
      const d = runtime.d;
      const msg =
        item.kind === "sample"
          ? telemetry.parse({
              ...stamp(),
              generation: d.generation,
              metric: d.type,
              value: item.value,
              unit: d.channels[0].unit,
            })
          : deviceEvent.parse({
              ...stamp(),
              generation: d.generation,
              event: d.type,
              value: item.value,
            });
      deliver(runtime, () =>
        publish(topic(d, "telemetry"), JSON.stringify(msg)),
      );
    });
  }, 1000);
  const timer = setInterval(() => {
    if (Date.now() - lastSync >= offlineMs) {
      devices.clear();
      engine.devices.clear();
    }
    for (const [key, r] of replies)
      if (r.expires <= Date.now()) replies.delete(key);
    request();
  }, heartbeatMs);
  return {
    client,
    devices,
    sample(deviceId: string, metric: string, value: number) {
      const d = devices.get(deviceId);
      const sensor = d?.channels.find((s) => s.metric === metric);
      if (
        !client.connected ||
        !d ||
        !sensor ||
        metric === "rfid" ||
        (metric === "motion" && ![0, 1].includes(value)) ||
        (sensor.minimum !== null && value < sensor.minimum) ||
        (sensor.maximum !== null && value > sensor.maximum)
      )
        throw Error("Device or value is not authorized");
      const msg = telemetry.parse({
        ...stamp(),
        generation: d.generation,
        metric,
        value,
        unit: sensor.unit,
      });
      publish(topic(d, "telemetry"), JSON.stringify(msg));
      return msg;
    },
    stop() {
      cancelDeliveries();
      clearInterval(clock);
      clearInterval(timer);
      for (const d of devices.values()) beat(d, false);
      client.end(!client.connected);
    },
  };
}
