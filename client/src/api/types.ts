export type UserRole = "USER" | "ADMIN";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  favouriteGenres: string[];
  isSynthetic: boolean;
  createdAt: string;
}

export interface Track {
  id: string;
  name: string;
  artists: string[];
  album: string;
  genres: string[];
  popularity: number;
  explicit: boolean;
  durationMs: number;
  danceability: number;
  energy: number;
  loudness: number;
  speechiness: number;
  acousticness: number;
  instrumentalness: number;
  liveness: number;
  valence: number;
  tempo: number;
}

export type RecommendationMethod = "hybrid" | "content" | "cf" | "popular";

export type Mood = "happy" | "sad" | "energetic" | "chill";

export interface RecommendationItem {
  track: Track;
  score: number;
  reason: string;
}

export interface RecommendationsResponse {
  method: RecommendationMethod;
  mood: Mood | null;
  recommendations: RecommendationItem[];
}

export interface TrackListResponse {
  tracks: Track[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SimilarTrackItem {
  track: Track;
  score: number;
}

export interface SimilarTracksResponse {
  trackId: string;
  similar: SimilarTrackItem[];
}

export interface GenreCount {
  genre: string;
  count: number;
}

export interface GenresResponse {
  genres: GenreCount[];
}

export type InteractionType = "PLAY" | "LIKE" | "DISLIKE" | "SKIP";

export interface Interaction {
  id: string;
  userId: string;
  trackId: string;
  type: InteractionType;
  createdAt: string;
}

export interface LikedEntry {
  track: Track;
  likedAt: string;
}

export interface LikesResponse {
  likes: LikedEntry[];
}

export interface PlaylistSummary {
  id: string;
  name: string;
  createdAt: string;
  trackCount: number;
}

export interface PlaylistTrackEntry {
  playlistTrackId: string;
  position: number;
  track: Track;
}

export type EvaluationMethodName =
  | "random"
  | "popular"
  | "content"
  | "cf"
  | "hybrid";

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
  createdAt: string;
  generatedAt: string;
  usersEvaluated: number | null;
  syntheticUsersTotal: number | null;
  catalogueSize: number | null;
  randomSeed: number | null;
  holdoutFraction: number | null;
  topK: number | null;
  metrics: MethodEvaluationMetrics[];
}

export interface GenreCountEntry {
  genre: string;
  count: number;
}

export interface UserStats {
  favouriteGenres: string[];
  topGenres: GenreCountEntry[];
  averageEnergy: number | null;
  averageValence: number | null;
  likedSongsCount: number;
  totalInteractions: number;
}

export interface PlaylistDetail {
  id: string;
  name: string;
  createdAt: string;
  tracks: PlaylistTrackEntry[];
}
