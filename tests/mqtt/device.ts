// Disable periodic samples for the single-message duplicate test only.
import { startSimulator } from "../../simulator/src/transport.js";
import { topic, stamp } from "@nexus/shared";
const sim = startSimulator(
  process.env.MQTT_URL!,
  process.env.MQTT_SIM_PASSWORD,
  false,
);
const timer = setInterval(() => {
  const device = sim.devices.get(process.env.TEST_DEVICE!);
  if (!device) return;
  clearInterval(timer);
  const reading = sim.sample(device.deviceId, "temperature", 22.375);
  const path = topic(device, "telemetry");
  // Same UUID with a different timestamp exercises the persistent ID constraint too.
  for (const msg of [
    reading,
    { ...reading, timestamp: new Date(Date.now() + 10).toISOString() },
    { ...reading, ...stamp(), value: 999 },
    { ...reading, ...stamp(), generation: device.generation + 1, value: 23 },
    { ...reading, ...stamp(), generation: undefined, value: 24 },
    {
      ...reading,
      ...stamp(),
      timestamp: new Date(Date.now() - 60000).toISOString(),
      value: 26,
    },
  ]) {
    sim.client.publish(path, JSON.stringify(msg), { qos: 1 });
  }
  sim.client.publish(path, "bad json", { qos: 1 });
  sim.client.publish(
    topic({ ...device, userId: crypto.randomUUID() }, "telemetry"),
    JSON.stringify({ ...reading, ...stamp(), value: 21 }),
    { qos: 1 },
  );
}, 100);
