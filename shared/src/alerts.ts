export const alertLabels = {
  THRESHOLD: "Sensor threshold",
  WATER_LOW: "Low water level",
  WATER_OVERFLOW: "Water overflow risk",
  DISCONNECTED: "Device disconnected",
  RECOVERED: "Device recovered",
  MALFUNCTION: "Device malfunction",
  NETWORK: "Network failure",
  RFID: "Unauthorized RFID",
  COMMAND: "Actuator command failed",
  AUTOMATION: "Automation failed",
  LEGACY: "Earlier alert",
} as const;
export type AlertType = keyof typeof alertLabels;
export const severityLabels = {
  INFO: "Information",
  WARNING: "Warning",
  CRITICAL: "Critical",
};
export type Incident = {
  id: string;
  type: AlertType;
  deviceId: string;
  deviceName: string;
  locationName: string;
  message: string;
  severity: keyof typeof severityLabels;
  actual: string | null;
  threshold: string | null;
  createdAt: string;
  observedAt: string | null;
  readAt: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionReason: string | null;
  executionId: string | null;
};
export type AlertSummary = {
  unread: number;
  active: number;
  acknowledged: number;
  critical: number;
  resolved: number;
  revision: string;
};
export type AlertPage = {
  items: Incident[];
  total: number;
  page: number;
  pages: number;
};
