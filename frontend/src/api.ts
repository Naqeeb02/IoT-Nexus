import { useState, useEffect } from "react";
export type Session = {
  user: {
    id: string;
    email: string;
    displayName: string;
    role: "ADMIN" | "USER";
  };
  expiresAt: string;
};
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
  signal?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(
    path.startsWith("analytics/") ? 120000 : 10000,
  );
  const response = await fetch("/api/v1/" + path, {
    method,
    credentials: "same-origin",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers:
      method !== "GET"
        ? { "Content-Type": "application/json", "X-Nexus-Request": "1" }
        : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok)
    throw new RequestError(
      result.error?.issues?.[0]?.message ??
        result.error?.message ??
        "Request failed.",
      response.status,
    );
  return result.data;
}
export function message(error: unknown) {
  return error instanceof RequestError
    ? error.message
    : "Could not reach IoT Nexus. Check your connection and try again.";
}

export type Device = {
  scenarios?: { scenarioId: string }[];
  ownerId?: string | null;
  type: string | null;
  groupName: string | null;
  id: string;
  name: string;
  key: string;
  kind: "SENSOR" | "ACTUATOR" | "HYBRID";
  location: { name: string; id: string };
  createdAt: string;
};
export type Details = Device & {
  configuration: null | {
    enabled: boolean;
    intervalSeconds: number;
    desired: string | null;
    simulation: unknown;
  };
  state: null | {
    connectivity: string;
    lastSeenAt: string | null;
    attributes: Record<string, unknown>;
  };
  sensors: {
    id: string;
    metric: string;
    unit: string;
    minimum: string | null;
    maximum: string | null;
  }[];
};
export type Summary = { accounts: number; devices: number };
async function inventory(signal: AbortSignal) {
  const devices: Device[] = [];
  for (let offset = 0; !signal.aborted; offset += 100) {
    const page = await api<Device[]>(
      "devices?limit=100&offset=" + offset,
      undefined,
      "GET",
      signal,
    );
    devices.push(...page);
    if (page.length < 100) break;
  }
  return devices;
}
export function useData<T>(path: string) {
  const [version, update] = useState(0);
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({
    path,
  });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    set({ path });
    const load =
      path === "devices"
        ? inventory(signal)
        : api<T>(path, undefined, "GET", signal);
    load
      .then((data) => {
        if (!signal.aborted) set({ path, data: data as T });
      })
      .catch((error) => {
        if (signal.aborted) return;
        if (error instanceof RequestError && error.status === 401)
          window.dispatchEvent(new Event("nexus-expired"));
        else set({ path, error: message(error) });
      });
    return () => controller.abort();
  }, [path, version]);
  return {
    ...(state.path === path ? state : {}),
    retry: () => update((v) => v + 1),
  };
}
