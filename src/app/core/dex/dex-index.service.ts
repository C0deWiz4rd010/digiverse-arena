import { Injectable, computed, signal } from '@angular/core';
import { decodeDexIndex, type DexEntry, type DexIndex, type RawDexIndex } from './dex-index';

const INDEX_URL = 'data/dex-index.json';

/**
 * Loads the static DigiDex index once and exposes it reactively. Everything that needs to know
 * "which Digimon exist and how they connect" reads from here — instant, offline, no API calls.
 */
@Injectable({ providedIn: 'root' })
export class DexIndexService {
  private readonly state = signal<DexIndex | null>(null);
  private readonly failed = signal(false);
  private loading: Promise<DexIndex> | null = null;

  readonly index = this.state.asReadonly();
  readonly ready = computed(() => this.state() !== null);
  readonly error = this.failed.asReadonly();
  readonly total = computed(() => this.state()?.entries.length ?? 0);

  /** Resolves the index (fetching it on first call). Safe to call repeatedly. */
  load(): Promise<DexIndex> {
    const current = this.state();
    if (current) return Promise.resolve(current);
    if (!this.loading) {
      this.failed.set(false);
      this.loading = fetch(INDEX_URL)
        .then((res) => {
          if (!res.ok) throw new Error(`Dex index ${res.status}`);
          return res.json() as Promise<RawDexIndex>;
        })
        .then((raw) => {
          const index = decodeDexIndex(raw);
          this.state.set(index);
          return index;
        })
        .catch((error: unknown) => {
          this.loading = null;
          this.failed.set(true);
          throw error;
        });
    }
    return this.loading;
  }

  get(id: number): DexEntry | undefined {
    return this.state()?.byId.get(id);
  }

  /** Synchronous accessor that throws when the index has not been loaded yet. */
  require(): DexIndex {
    const index = this.state();
    if (!index) throw new Error('Dex index not loaded');
    return index;
  }
}
