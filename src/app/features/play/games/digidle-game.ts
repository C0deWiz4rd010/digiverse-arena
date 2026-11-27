import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { DexIndexService } from '../../../core/dex/dex-index.service';
import { TIER_LABELS, searchDex, type DexEntry } from '../../../core/dex/dex-index';
import { GameService } from '../../../core/game/game.service';
import { SoundService } from '../../../core/feedback/sound.service';
import { ToastService } from '../../../core/feedback/toast.service';
import { dayIndex } from '../../../core/utils/seed';
import { DigiSprite } from '../../../design-system/components/digi-sprite';
import {
  DIGIDLE_TRIES,
  digidleCompare,
  digidleShare,
  digidleTarget,
  type Clue,
  type DigidleRow,
} from '../../../game/minigames/minigames';
import type { GameResult } from './game-result';

/** Digidle — guess the daily Digimon from attribute/stage/type/field/year clues. */
@Component({
  selector: 'app-digidle-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="cab-hud">
      <span>DIGIDLE <strong>#{{ day % 10000 }}</strong></span>
      <span>TRIES <strong>{{ rows().length }}</strong>/{{ tries }}</span>
    </div>

    @if (done()) {
      <div class="reveal cab-stage">
        @if (target(); as t) {
          <digi-sprite [dexId]="t.id" [image]="t.image" [alt]="t.name" [size]="170" />
          <span class="cab-name">{{ t.name }}</span>
        }
      </div>
      <p class="verdict">{{ solved() ? 'Solved in ' + rows().length + ' — nice!' : 'Out of tries. A new Digimon tomorrow!' }}</p>
      <button class="btn btn--primary" type="button" (click)="share()">📋 Copy result</button>
    } @else {
      <div class="guess">
        <label class="sr-only" for="digidle-input">Guess a Digimon</label>
        <input
          id="digidle-input"
          class="input"
          type="search"
          autocomplete="off"
          placeholder="Type a Digimon name…"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          (keydown.enter)="submitFirst()"
        />
        @if (suggestions().length) {
          <ul class="suggest" role="listbox">
            @for (s of suggestions(); track s.id) {
              <li>
                <button type="button" (click)="guess(s)">
                  <digi-sprite [dexId]="s.id" [image]="s.image" [alt]="s.name" [size]="34" />
                  {{ s.name }}
                </button>
              </li>
            }
          </ul>
        }
      </div>
    }

    <div class="table" role="table" aria-label="Guesses">
      <div class="tr th" role="row">
        <span role="columnheader">Digimon</span>
        <span role="columnheader">Stage</span>
        <span role="columnheader">Attr</span>
        <span role="columnheader">Type</span>
        <span role="columnheader">Field</span>
        <span role="columnheader">Year</span>
        <span role="columnheader">Evo</span>
      </div>
      @for (r of rowsDesc(); track r.guess.id) {
        <div class="tr" role="row">
          <span class="td td--name" role="cell">
            <digi-sprite [dexId]="r.guess.id" [image]="r.guess.image" [alt]="r.guess.name" [size]="38" />
            <small>{{ r.guess.name }}</small>
          </span>
          <span class="td" role="cell" [attr.data-c]="r.stage">{{ tierLabel(r.guess.tier) }} {{ arrow(r.stage) }}</span>
          <span class="td" role="cell" [attr.data-c]="r.attribute">{{ r.guess.attribute }}</span>
          <span class="td" role="cell" [attr.data-c]="r.type">{{ r.guess.types[0] || '—' }}</span>
          <span class="td" role="cell" [attr.data-c]="r.field">{{ fieldName(r.guess) }}</span>
          <span class="td" role="cell" [attr.data-c]="r.year">{{ r.guess.year || '?' }} {{ arrow(r.year) }}</span>
          <span class="td" role="cell" [attr.data-c]="r.evolution">{{ r.evolution === 'match' ? '✓' : r.evolution === 'close' ? 'Linked' : '✗' }}</span>
        </div>
      }
    </div>
    <p class="legend"><i data-c="match"></i> match <i data-c="partial"></i> partial / linked <i data-c="miss"></i> miss · ▲▼ target is higher/lower</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .guess {
      position: relative;
    }
    .suggest {
      position: absolute;
      left: 0;
      right: 0;
      top: 100%;
      z-index: 5;
      margin: 4px 0 0;
      padding: 4px;
      list-style: none;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-strong);
      background: var(--color-bg-800);
      box-shadow: var(--shadow-pop);
    }
    .suggest button {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      text-align: left;
      cursor: pointer;
    }
    .suggest button:hover {
      background: var(--color-surface-hover);
    }
    .table {
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow-x: auto;
    }
    .tr {
      display: grid;
      grid-template-columns: 1.6fr repeat(6, 1fr);
      gap: 4px;
      min-width: 560px;
      animation: page-in 0.4s var(--ease-out) both;
    }
    .th span {
      font-family: var(--font-pixel);
      font-size: 0.55rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--text-soft);
      text-align: center;
    }
    .td {
      display: grid;
      place-items: center;
      min-height: 52px;
      padding: 4px;
      border-radius: 6px;
      background: #1c2235;
      font-size: 0.68rem;
      font-weight: 700;
      text-align: center;
      line-height: 1.15;
    }
    .td--name {
      display: flex;
      gap: 4px;
      background: transparent;
      text-align: left;
      justify-content: flex-start;
    }
    [data-c='match'] {
      background: #138a4e;
    }
    [data-c='partial'],
    [data-c='close'] {
      background: #a37a0e;
    }
    [data-c='higher'],
    [data-c='lower'] {
      background: #3a2b52;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: var(--text-2xs);
      color: var(--text-soft);
    }
    .legend i {
      display: inline-block;
      width: 12px;
      height: 12px;
      border-radius: 3px;
      background: #1c2235;
    }
    .verdict {
      margin: 0;
      text-align: center;
      font-family: var(--font-display);
      font-size: var(--text-lg);
    }
  `,
})
export class DigidleGame {
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);

  readonly finished = output<GameResult>();

  protected readonly day = dayIndex();
  protected readonly tries = DIGIDLE_TRIES;
  protected readonly query = signal('');

  protected readonly target = computed(() => {
    const index = this.dex.index();
    return index ? digidleTarget(index, this.day) : null;
  });
  protected readonly rows = computed<DigidleRow[]>(() => {
    const index = this.dex.index();
    const t = this.target();
    if (!index || !t) return [];
    return this.game
      .daily()
      .digidleGuesses.map((id) => index.byId.get(id))
      .filter((e): e is DexEntry => !!e)
      .map((g) => digidleCompare(g, t));
  });
  protected readonly rowsDesc = computed(() => [...this.rows()].reverse());
  protected readonly solved = computed(() => this.game.daily().digidleSolved);
  protected readonly done = computed(() => this.solved() || this.rows().length >= DIGIDLE_TRIES);
  protected readonly suggestions = computed(() => {
    const index = this.dex.index();
    const q = this.query().trim();
    if (!index || q.length < 2) return [];
    const guessed = new Set(this.game.daily().digidleGuesses);
    return searchDex(index, q, 8).filter((e) => !guessed.has(e.id) && e.level !== null);
  });

  protected tierLabel(t: number): string {
    return TIER_LABELS[t] ?? '?';
  }

  protected arrow(c: Clue): string {
    return c === 'higher' ? '▲' : c === 'lower' ? '▼' : '';
  }

  protected fieldName(e: DexEntry): string {
    const f = e.fields[0];
    return f ? (this.dex.index()?.fieldById.get(f)?.name ?? '—') : '—';
  }

  protected submitFirst(): void {
    const first = this.suggestions()[0];
    if (first) this.guess(first);
  }

  protected guess(e: DexEntry): void {
    const t = this.target();
    if (!t || this.done()) return;
    const solved = e.id === t.id;
    this.game.digidleGuess(e.id, solved);
    this.game.markSeen([e.id]);
    this.query.set('');
    this.sound.play(solved ? 'fanfare' : 'tick');
    if (solved || this.rows().length >= DIGIDLE_TRIES) {
      this.game.markSeen([t.id]);
      const n = this.rows().length;
      this.finished.emit({
        score: solved ? 200 + (DIGIDLE_TRIES - n) * 90 : 60,
        won: solved,
        featured: solved ? [t.id, t.id, t.id] : [t.id],
        summary: solved ? `Solved in ${n} guess${n === 1 ? '' : 'es'}` : `It was ${t.name}`,
      });
    }
  }

  protected async share(): Promise<void> {
    const text = digidleShare(this.rows(), this.day, this.solved());
    try {
      await navigator.clipboard.writeText(text);
      this.toasts.success('Copied!', 'Share your Digidle result.', '📋');
    } catch {
      this.toasts.push({ title: 'Copy failed', message: text, icon: '📋', tone: 'info' }, 8000);
    }
  }
}
