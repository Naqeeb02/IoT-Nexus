export const labs = {
  classroom: {
    title: "Smart Classroom",
    types: ["temperature", "motion", "light", "fan", "lamp"],
  },
  home: {
    title: "Smart Home",
    types: ["rfid", "lock", "motion", "buzzer", "lamp"],
  },
  water: { title: "Smart Water Management", types: ["water", "pump"] },
} as const;
export type LabKey = keyof typeof labs;
export const labRanges: Record<string, [number, number]> = {
  temperature: [0, 50],
  light: [0, 1000],
  water: [0, 100],
};
export type LabEvent = {
  at: string;
  topic: string;
  message: string;
  id: string;
};
export type LabDevice = {
  id: string;
  type: string;
  mode: string;
  observedMode?: string;
  value: string | number | null;
  status: string;
  confirmed: boolean;
  at: string | null;
  command: string | null;
};
export type LabView = {
  external?: boolean;
  tank?: {
    level: number | null;
    distance: number | null;
    condition: string;
    pump: string;
  };
  phase: "Ready" | "Running" | "Paused";
  devices: LabDevice[];
  events: LabEvent[];
  rules: {
    id: string;
    name: string;
    enabled: boolean;
    active: boolean;
    last: string | null;
  }[];
  alerts: string[];
};
