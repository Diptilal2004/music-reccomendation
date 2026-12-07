/**
 * Mood filtering on raw (0–1) valence/energy values.
 * Thresholds partition the two features:
 *   happy      valence >= 0.5
 *   sad        valence <  0.5
 *   energetic  energy  >= 0.7
 *   chill      energy  <  0.5
 */
export const MOODS = ["happy", "sad", "energetic", "chill"] as const;

export type Mood = (typeof MOODS)[number];

export interface MoodFeatures {
  valence: number;
  energy: number;
}

export function matchesMood(features: MoodFeatures, mood: Mood): boolean {
  switch (mood) {
    case "happy":
      return features.valence >= 0.5;
    case "sad":
      return features.valence < 0.5;
    case "energetic":
      return features.energy >= 0.7;
    case "chill":
      return features.energy < 0.5;
  }
}

export function filterByMood<T extends MoodFeatures>(
  entries: readonly T[],
  mood?: Mood,
): T[] {
  if (mood === undefined) {
    return [...entries];
  }
  return entries.filter((entry: T) => matchesMood(entry, mood));
}
