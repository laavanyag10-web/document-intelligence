import { HealthStatus } from "../domain/health";

/** Returns the current health status payload for the service. */
export function getHealthStatus(serviceName: string): HealthStatus {
  return {
    service: serviceName,
    status: "ok",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime())
  };
}
