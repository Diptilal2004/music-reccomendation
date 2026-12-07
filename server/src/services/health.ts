export interface HealthStatus {
  status: "ok";
}

/**
 * Reports that the server process is up.
 * A database readiness check will be added here when the first
 * Prisma-backed service lands; intentionally no DB access yet so
 * `/api/health` works before PostgreSQL is provisioned/migrated.
 */
export function getHealthStatus(): HealthStatus {
  return { status: "ok" };
}
