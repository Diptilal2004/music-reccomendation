/**
 * Item-item collaborative filtering over binary positive
 * interactions (LIKE / PLAY). Each track is a binary vector over
 * users; cosine similarity between two tracks is
 * co-occurrence / sqrt(countA * countB).
 */

export interface PositiveInteraction {
  userId: string;
  trackId: string;
}

export interface CfNeighbor {
  trackId: string;
  similarity: number;
}

export const CF_MAX_NEIGHBORS = 50;

/**
 * Builds the top-N neighbours per track. Pair counts are accumulated
 * per user from their distinct positively-interacted tracks, so a
 * user who liked the same track twice still counts once (binary).
 */
export function buildItemCfNeighbors(
  positiveInteractions: readonly PositiveInteraction[],
  maxNeighbors: number = CF_MAX_NEIGHBORS,
): Map<string, CfNeighbor[]> {
  if (!Number.isInteger(maxNeighbors) || maxNeighbors < 1) {
    throw new RangeError(
      `maxNeighbors must be a positive integer, got ${maxNeighbors}`,
    );
  }

  const tracksByUser: Map<string, Set<string>> = new Map();
  for (const interaction of positiveInteractions) {
    let tracks: Set<string> | undefined = tracksByUser.get(interaction.userId);
    if (tracks === undefined) {
      tracks = new Set<string>();
      tracksByUser.set(interaction.userId, tracks);
    }
    tracks.add(interaction.trackId);
  }

  const trackUserCounts: Map<string, number> = new Map();
  const pairCounts: Map<string, { left: string; right: string; count: number }> =
    new Map();

  for (const tracks of tracksByUser.values()) {
    const trackIds: string[] = [...tracks];
    for (const trackId of trackIds) {
      trackUserCounts.set(trackId, (trackUserCounts.get(trackId) ?? 0) + 1);
    }
    for (let i = 0; i < trackIds.length; i += 1) {
      for (let j = i + 1; j < trackIds.length; j += 1) {
        const first: string = trackIds[i] as string;
        const second: string = trackIds[j] as string;
        const left: string = first < second ? first : second;
        const right: string = first < second ? second : first;
        const key: string = `${left}\u0000${right}`;
        const existing: { left: string; right: string; count: number } | undefined =
          pairCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          pairCounts.set(key, { left, right, count: 1 });
        }
      }
    }
  }

  const adjacency: Map<string, Map<string, number>> = new Map();
  const addNeighbor = (
    from: string,
    to: string,
    similarity: number,
  ): void => {
    let neighbors: Map<string, number> | undefined = adjacency.get(from);
    if (neighbors === undefined) {
      neighbors = new Map<string, number>();
      adjacency.set(from, neighbors);
    }
    neighbors.set(to, similarity);
  };

  for (const { left, right, count } of pairCounts.values()) {
    const leftCount: number = trackUserCounts.get(left) as number;
    const rightCount: number = trackUserCounts.get(right) as number;
    const similarity: number = count / Math.sqrt(leftCount * rightCount);
    addNeighbor(left, right, similarity);
    addNeighbor(right, left, similarity);
  }

  const result: Map<string, CfNeighbor[]> = new Map();
  for (const [trackId, neighbors] of adjacency.entries()) {
    const sorted: CfNeighbor[] = [...neighbors.entries()]
      .map(([neighborId, similarity]: [string, number]) => ({
        trackId: neighborId,
        similarity,
      }))
      .sort((leftNeighbor: CfNeighbor, rightNeighbor: CfNeighbor) =>
        rightNeighbor.similarity !== leftNeighbor.similarity
          ? rightNeighbor.similarity - leftNeighbor.similarity
          : leftNeighbor.trackId < rightNeighbor.trackId
            ? -1
            : leftNeighbor.trackId > rightNeighbor.trackId
              ? 1
              : 0,
      )
      .slice(0, maxNeighbors);
    result.set(trackId, sorted);
  }

  return result;
}
