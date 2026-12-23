export const chartLimit = 180;
export type Point = { at: string; value: number };
export type LiveDevice = {
  id: string;
  name: string;
  key: string;
  kind: "SENSOR" | "ACTUATOR" | "HYBRID";
  type: string | null;
  location: { name: string; id: string };
  status: "Online" | "Offline" | "Unconnected" | "Malfunctioning" | "Paused";
  lastSeen: string | null;
  interval: number | null;
  desired: string | null;
  value: string | number | null;
  at: string | null;
  unit: string;
};
export type Snapshot = {
  devices: LiveDevice[];
  activity: { deviceId: string; name: string; at: string; text: string }[];
};
