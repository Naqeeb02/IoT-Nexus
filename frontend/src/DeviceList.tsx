import { catalog } from "@nexus/shared";
import type { Device } from "./api";
import { Link } from "react-router";
import { ChevronRight, Cpu, MapPin } from "lucide-react";
export const kinds = {
  SENSOR: "Sensor",
  ACTUATOR: "Actuator",
  HYBRID: "Hybrid",
};
export function DeviceList({ devices }: { devices: Device[] }) {
  return (
    <ul className="divide-y divide-line">
      {devices.map((item) => (
        <li key={item.id}>
          <Link
            to={"/devices/" + item.id}
            className="flex items-center gap-3 px-5 py-4 hover:text-accent group"
          >
            <span className="tile">
              <Cpu size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words text-sm">{item.name}</p>
              <p className="mt-1 muted flex items-center gap-1 text-xs">
                <MapPin size={13} className="shrink-0" />
                <span className="break-all">
                  {[item.location.name, item.groupName, item.key]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </p>
            </div>
            <span className="text-xs muted font-medium">
              {item.type ? catalog[item.type]?.label : kinds[item.kind]}
            </span>
            <ChevronRight
              size={16}
              className="shrink-0 muted group-hover:text-accent"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
