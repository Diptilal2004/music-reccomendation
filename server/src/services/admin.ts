import type { EvaluationRun } from "@prisma/client";

import { prisma } from "../lib/prisma.js";

export const EVALUATION_METHOD_ORDER = [
  "random",
  "popular",
  "content",
  "cf",
  "hybrid",
] as const;

export type EvaluationMethodName =
  (typeof EVALUATION_METHOD_ORDER)[number];

export interface MethodEvaluationMetrics {
  method: EvaluationMethodName;
  precisionAt10: number;
  recallAt10: number;
  ndcgAt10: number;
  catalogueCoverage: number;
  intraListDiversity: number;
}

export interface AdminEvaluation {
  id: string;
  createdAt: Date;
  generatedAt: string;
  usersEvaluated: number | null;
  syntheticUsersTotal: number | null;
  catalogueSize: number | null;
  randomSeed: number | null;
  holdoutFraction: number | null;
  topK: number | null;
  metrics: MethodEvaluationMetrics[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readMetricValue(record: Record<string, unknown>, key: string): number {
  return readNumber(record[key]) ?? 0;
}

function parseMetrics(
  results: unknown,
): MethodEvaluationMetrics[] {
  if (!isRecord(results)) {
    return [];
  }
  const metricsByMethod: unknown = results["metrics"];
  if (!isRecord(metricsByMethod)) {
    return [];
  }

  const metrics: MethodEvaluationMetrics[] = [];
  for (const method of EVALUATION_METHOD_ORDER) {
    const rawMethodMetrics: unknown = metricsByMethod[method];
    if (!isRecord(rawMethodMetrics)) {
      continue;
    }
    metrics.push({
      method,
      precisionAt10: readMetricValue(rawMethodMetrics, "precisionAt10"),
      recallAt10: readMetricValue(rawMethodMetrics, "recallAt10"),
      ndcgAt10: readMetricValue(rawMethodMetrics, "ndcgAt10"),
      catalogueCoverage: readMetricValue(
        rawMethodMetrics,
        "catalogueCoverage",
      ),
      intraListDiversity: readMetricValue(
        rawMethodMetrics,
        "intraListDiversity",
      ),
    });
  }
  return metrics;
}

/**
 * The most recent evaluation run, normalized for the admin API.
 * Stored `results` JSON is treated as untrusted shape-wise:
 * missing/invalid numbers become 0 and unknown methods are dropped.
 * Returns null when no run has been stored yet.
 */
export async function getLatestEvaluation(): Promise<AdminEvaluation | null> {
  const run: EvaluationRun | null = await prisma.evaluationRun.findFirst({
    orderBy: { createdAt: "desc" },
  });
  if (run === null) {
    return null;
  }

  const results: Record<string, unknown> = isRecord(run.results)
    ? run.results
    : {};
  const generatedAtValue: unknown = results["generatedAt"];

  return {
    id: run.id,
    createdAt: run.createdAt,
    generatedAt:
      typeof generatedAtValue === "string"
        ? generatedAtValue
        : run.createdAt.toISOString(),
    usersEvaluated: readNumber(results["usersEvaluated"]),
    syntheticUsersTotal: readNumber(results["syntheticUsersTotal"]),
    catalogueSize: readNumber(results["catalogueSize"]),
    randomSeed: readNumber(results["randomSeed"]),
    holdoutFraction: readNumber(results["holdoutFraction"]),
    topK: readNumber(results["topK"]),
    metrics: parseMetrics(run.results),
  };
}
