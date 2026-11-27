import { Injectable, signal } from '@angular/core';
import type { DexEntry } from '../dex/dex-index';

export type Cinematic =
  | { kind: 'digivolve'; from: DexEntry; to: DexEntry; nickname?: string }
  | { kind: 'warp'; from: DexEntry; to: DexEntry }
  | { kind: 'hatch'; to: DexEntry; egg: string }
  | { kind: 'digitize'; to: DexEntry };

interface Pending {
  cinematic: Cinematic;
  resolve: () => void;
}

/** Queue of full-screen story moments, rendered by {@link CinematicHost} in the app shell. */
@Injectable({ providedIn: 'root' })
export class CinematicService {
  private readonly queue: Pending[] = [];
  readonly current = signal<Pending | null>(null);

  play(cinematic: Cinematic): Promise<void> {
    return new Promise((resolve) => {
      this.queue.push({ cinematic, resolve });
      if (!this.current()) this.next();
    });
  }

  done(): void {
    this.current()?.resolve();
    this.current.set(null);
    this.next();
  }

  private next(): void {
    const item = this.queue.shift();
    if (item) this.current.set(item);
  }
}
