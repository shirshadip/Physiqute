/**
 * Typed live bridge sharing simulation telemetry from the Physics Studio (/)
 * into the Graphing Studio (/graphing). Zero rendering coupling.
 */

import type { TelemetrySample } from "@/lib/persistence";

export const TELEMETRY_BRIDGE_KEY = "physiqute_sim_telemetry_v1";

export interface SimulationTelemetryPacket {
  objectName: string;
  sceneName: string;
  updatedAt: number;
  samples: TelemetrySample[];
}

export function publishSimulationTelemetry(packet: SimulationTelemetryPacket): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TELEMETRY_BRIDGE_KEY, JSON.stringify(packet));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function readSimulationTelemetry(): SimulationTelemetryPacket | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TELEMETRY_BRIDGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimulationTelemetryPacket;
    if (!Array.isArray(parsed.samples)) return null;
    return parsed;
  } catch {
    return null;
  }
}
