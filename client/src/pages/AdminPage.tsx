import {
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { JSX } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { fetchAdminEvaluation } from "../api/admin";
import { isApiErrorWithStatus } from "../api/client";
import type {
  AdminEvaluation,
  EvaluationMethodName,
  MethodEvaluationMetrics,
} from "../api/types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { formatDateTime } from "../lib/format";

const METHOD_LABELS: Record<EvaluationMethodName, string> = {
  random: "Random",
  popular: "Popular",
  content: "Content",
  cf: "CF",
  hybrid: "Hybrid",
};

type MetricKey =
  | "precisionAt10"
  | "recallAt10"
  | "ndcgAt10"
  | "catalogueCoverage"
  | "intraListDiversity";

interface MetricChartConfig {
  key: MetricKey;
  title: string;
  color: string;
}

const METRIC_CHARTS: MetricChartConfig[] = [
  { key: "precisionAt10", title: "Precision@10", color: "#34d399" },
  { key: "recallAt10", title: "Recall@10", color: "#38bdf8" },
  { key: "ndcgAt10", title: "NDCG@10", color: "#a78bfa" },
  { key: "catalogueCoverage", title: "Catalogue coverage", color: "#fbbf24" },
  {
    key: "intraListDiversity",
    title: "Intra-list diversity",
    color: "#fb7185",
  },
];

interface ChartRow {
  method: string;
  value: number;
}

function MetricChart({
  config,
  metrics,
}: {
  config: MetricChartConfig;
  metrics: readonly MethodEvaluationMetrics[];
}): JSX.Element {
  const data: ChartRow[] = metrics.map((metric: MethodEvaluationMetrics) => ({
    method: METHOD_LABELS[metric.method],
    value: metric[config.key],
  }));

  return (
    <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5">
      <h2 className="font-semibold">{config.title}</h2>
      <div className="mt-3">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#262626" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="method"
              tick={{ fill: "#a3a3a3", fontSize: 12 }}
              axisLine={{ stroke: "#404040" }}
              tickLine={false}
            />
            <YAxis
              domain={[0, 1]}
              tick={{ fill: "#a3a3a3", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number): string => value.toFixed(2)}
            />
            <Tooltip
              formatter={(value: unknown): [string, string] => [
                typeof value === "number" ? value.toFixed(4) : String(value),
                config.title,
              ]}
              contentStyle={{
                backgroundColor: "#171717",
                border: "1px solid #404040",
                borderRadius: 12,
                color: "#f5f5f5",
              }}
              cursor={{ fill: "rgba(255,255,255,0.06)" }}
            />
            <Bar
              dataKey="value"
              fill={config.color}
              radius={[6, 6, 0, 0]}
              maxBarSize={48}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function SummaryStat({
  label,
  value,
}: {
  label: string;
  value: string;
}): JSX.Element {
  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </p>
      <p className="mt-1.5 truncate text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

export function AdminPage(): JSX.Element {
  const evaluationQuery: UseQueryResult<AdminEvaluation | null> =
    useQuery<AdminEvaluation | null>({
      queryKey: ["admin-evaluation"],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchAdminEvaluation(signal),
      retry: (failureCount: number, error: unknown) =>
        !isApiErrorWithStatus(error, 403) && failureCount < 2,
    });

  if (evaluationQuery.isPending) {
    return <LoadingState message="Loading evaluation results…" />;
  }

  if (evaluationQuery.isError) {
    if (isApiErrorWithStatus(evaluationQuery.error, 403)) {
      return (
        <EmptyState
          title="Admins only"
          message="This page compares recommendation methods on the offline evaluation, but your account doesn't have the ADMIN role."
        />
      );
    }
    return (
      <ErrorState
        message={evaluationQuery.error.message}
        onRetry={() => {
          void evaluationQuery.refetch();
        }}
      />
    );
  }

  const evaluation: AdminEvaluation | null = evaluationQuery.data;

  if (evaluation === null) {
    return (
      <div>
        <header>
          <h1 className="text-2xl font-bold sm:text-3xl">Admin · Evaluation</h1>
        </header>
        <div className="mt-6">
          <EmptyState
            title="No evaluation runs yet"
            message="Run npm run evaluate in the terminal to generate results, then reload this page."
            actionLabel="Retry"
            onAction={() => {
              void evaluationQuery.refetch();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Admin · Evaluation</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Offline comparison on synthetic users (temporal 80/20 holdout, no
          leakage). Run generated {formatDateTime(evaluation.generatedAt)}.
        </p>
      </header>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryStat
          label="Users evaluated"
          value={evaluation.usersEvaluated?.toLocaleString() ?? "—"}
        />
        <SummaryStat
          label="Synthetic users"
          value={evaluation.syntheticUsersTotal?.toLocaleString() ?? "—"}
        />
        <SummaryStat
          label="Catalogue tracks"
          value={evaluation.catalogueSize?.toLocaleString() ?? "—"}
        />
        <SummaryStat
          label="Holdout / seed"
          value={
            evaluation.holdoutFraction !== null &&
            evaluation.randomSeed !== null
              ? `${String(Math.round(evaluation.holdoutFraction * 100))}% · ${String(evaluation.randomSeed)}`
              : "—"
          }
        />
      </div>

      {evaluation.metrics.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No method metrics in this run"
            message="The stored evaluation has no per-method metrics. Run npm run evaluate again to regenerate it."
          />
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            {METRIC_CHARTS.map((config: MetricChartConfig) => (
              <MetricChart
                key={config.key}
                config={config}
                metrics={evaluation.metrics}
              />
            ))}
          </div>

          <section className="mt-6 overflow-x-auto rounded-2xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5">
            <h2 className="font-semibold">Exact values</h2>
            <table className="mt-3 w-full min-w-160 text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-800 text-neutral-400">
                  <th className="py-2 pr-4 font-medium">Method</th>
                  <th className="py-2 pr-4 font-medium">Precision@10</th>
                  <th className="py-2 pr-4 font-medium">Recall@10</th>
                  <th className="py-2 pr-4 font-medium">NDCG@10</th>
                  <th className="py-2 pr-4 font-medium">Coverage</th>
                  <th className="py-2 font-medium">Diversity</th>
                </tr>
              </thead>
              <tbody>
                {evaluation.metrics.map((metric: MethodEvaluationMetrics) => (
                  <tr
                    key={metric.method}
                    className="border-b border-neutral-900 text-neutral-200"
                  >
                    <td className="py-2 pr-4 font-medium text-white">
                      {METHOD_LABELS[metric.method]}
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{metric.precisionAt10.toFixed(4)}</td>
                    <td className="py-2 pr-4 tabular-nums">{metric.recallAt10.toFixed(4)}</td>
                    <td className="py-2 pr-4 tabular-nums">{metric.ndcgAt10.toFixed(4)}</td>
                    <td className="py-2 pr-4 tabular-nums">{metric.catalogueCoverage.toFixed(4)}</td>
                    <td className="py-2 tabular-nums">{metric.intraListDiversity.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

export default AdminPage;
