import type { JSX, ReactNode } from "react";

export function LoadingState({ message }: { message: string }): JSX.Element {
  return (
    <div
      className="flex flex-col items-center justify-center gap-4 py-16"
      role="status"
    >
      <span
        className="h-10 w-10 animate-spin rounded-full border-4 border-neutral-700 border-t-emerald-400"
        aria-hidden="true"
      />
      <p className="text-sm text-neutral-400">{message}</p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}): JSX.Element {
  return (
    <div
      className="rounded-2xl border border-red-900 bg-red-950/40 px-6 py-10 text-center"
      role="alert"
    >
      <p className="text-lg font-medium text-red-300">
        Something went wrong
      </p>
      <p className="mt-2 text-sm text-red-200/80">{message}</p>
      {onRetry !== undefined && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 rounded-full bg-red-500 px-5 py-2 text-sm font-medium text-white hover:bg-red-400"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}): JSX.Element {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-800 bg-neutral-900/60 px-6 py-12 text-center">
      <p className="text-lg font-medium text-neutral-200">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-neutral-400">
        {message}
      </p>
      {actionLabel !== undefined && onAction !== undefined && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-neutral-950 hover:bg-emerald-400"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonCard(): JSX.Element {
  return (
    <div
      className="animate-pulse rounded-2xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5"
      aria-hidden="true"
    >
      <div className="flex items-start gap-4">
        <div className="h-14 w-14 shrink-0 rounded-xl bg-neutral-800" />
        <div className="flex-1 space-y-2.5">
          <div className="h-4 w-2/5 rounded bg-neutral-800" />
          <div className="h-3 w-1/3 rounded bg-neutral-800" />
          <div className="h-3 w-1/2 rounded bg-neutral-800" />
          <div className="flex gap-1.5 pt-1">
            <div className="h-5 w-16 rounded-full bg-neutral-800" />
            <div className="h-5 w-12 rounded-full bg-neutral-800" />
          </div>
        </div>
      </div>
      <div className="mt-4 h-9 rounded-lg bg-neutral-800" />
      <div className="mt-4 flex gap-2">
        <div className="h-8 w-24 rounded-full bg-neutral-800" />
        <div className="h-8 w-28 rounded-full bg-neutral-800" />
      </div>
    </div>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }): JSX.Element {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_unused: unknown, index: number) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }): JSX.Element {
  return (
    <p
      className="rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-200"
      role="alert"
    >
      {children}
    </p>
  );
}
