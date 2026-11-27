import { Injectable, signal } from '@angular/core';
import type { BattleSetup, BattleState } from '../../game/battle/battle-engine';

export interface BattleResultView {
  title: string;
  lines: { icon: string; text: string }[];
  /** Dex ids to show as "fragments gained" sprites. */
  fragments: number[];
}

export interface BattleRequest {
  setup: BattleSetup;
  title: string;
  subtitle?: string;
  /** Field background image. */
  fieldImage?: string;
  fieldName?: string;
  /** Allow running away (quick battles). */
  canFlee?: boolean;
  returnTo: string;
  /** Called once when the battle ends (or the player flees → winner 'enemy'). */
  resolve: (state: BattleState, fled: boolean) => Promise<BattleResultView>;
}

/** Hands a battle from the screen that starts it (Gate, quick battle) to the battle screen. */
@Injectable({ providedIn: 'root' })
export class BattleSessionService {
  readonly pending = signal<BattleRequest | null>(null);

  start(request: BattleRequest): void {
    this.pending.set(request);
  }

  clear(): void {
    this.pending.set(null);
  }
}
