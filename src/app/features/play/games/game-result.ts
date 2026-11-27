/** What every arcade game reports when a session ends. */
export interface GameResult {
  /** Normalised score (roughly 0..1000+). */
  score: number;
  won: boolean;
  /** Dex ids shown during the game — they receive fragments. */
  featured: number[];
  summary: string;
}
