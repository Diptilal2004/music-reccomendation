import { useState, type JSX } from "react";

import { useRecordInteraction } from "../hooks/useInteractions";
import type { InteractionType, Track } from "../api/types";

const BUTTONS: Array<{
  type: InteractionType;
  label: string;
  symbol: string;
  className: string;
}> = [
  {
    type: "LIKE",
    label: "Like",
    symbol: "♥",
    className:
      "border-emerald-800 text-emerald-300 hover:bg-emerald-950",
  },
  {
    type: "DISLIKE",
    label: "Dislike",
    symbol: "✕",
    className: "border-red-900 text-red-300 hover:bg-red-950",
  },
  {
    type: "SKIP",
    label: "Skip",
    symbol: "⏭",
    className: "border-neutral-700 text-neutral-300 hover:bg-neutral-800",
  },
];

export function InteractionButtons({
  trackId,
  track,
}: {
  trackId: string;
  track?: Track;
}): JSX.Element {
  const interactionMutation: ReturnType<typeof useRecordInteraction> =
    useRecordInteraction();
  const [localError, setLocalError] = useState<string | null>(null);

  const isPendingForThisTrack: boolean =
    interactionMutation.isPending &&
    interactionMutation.variables?.trackId === trackId;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {BUTTONS.map((button) => (
          <button
            key={button.type}
            type="button"
            aria-label={`${button.label} this song`}
            disabled={isPendingForThisTrack}
            onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              setLocalError(null);
              interactionMutation.mutate(
                {
                  trackId,
                  type: button.type,
                  ...(track !== undefined ? { track } : {}),
                },
                {
                  onError: (error: Error) => {
                    setLocalError(error.message);
                  },
                },
              );
            }}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${button.className}`}
          >
            <span aria-hidden="true">{button.symbol}</span> {button.label}
          </button>
        ))}
      </div>
      {localError !== null && (
        <p className="mt-2 text-xs text-red-300" role="alert">
          {localError}
        </p>
      )}
    </div>
  );
}
