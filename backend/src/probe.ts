import { randomUUID } from "node:crypto";
import { decode, responseSchema, topics } from "@nexus/shared";
import type { MqttClient } from "mqtt";

export function simulatorProbe(client: MqttClient) {
  let pending: Promise<boolean> | undefined;
  return () => {
    if (!client.connected) return Promise.resolve(false);
    // Concurrent HTTP callers share one short-lived round trip.
    pending ??= new Promise<boolean>((resolve) => {
      const id = randomUUID();
      function receive(topic: string, data: Buffer) {
        if (
          topic === topics.response &&
          decode(responseSchema, data.toString())?.id === id
        )
          finish(true);
      }
      function finish(ok: boolean) {
        clearTimeout(timer);
        client.off("message", receive);
        resolve(ok);
      }
      const timer = setTimeout(() => finish(false), 2000);
      client.on("message", receive);
      client.publish(topics.request, JSON.stringify({ id }), (err) => {
        if (err) finish(false);
      });
    }).finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
