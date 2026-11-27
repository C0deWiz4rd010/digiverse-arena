import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { byTier, type DexEntry } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { SoundService } from '../../core/feedback/sound.service';
import { DexCard } from '../../design-system/components/dex-card';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { evolutionOptions } from '../../game/evolution/digivolve';
import { MAX_SQUAD, type OwnedDigimon } from '../../game/model/save';
import { combatPower } from '../../game/model/stats';

type Tab = 'roster' | 'fragments';
type SortKey = 'level' | 'recent' | 'power' | 'name';

@Component({
  selector: 'app-roster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DexCard, DigiSprite],
  template: `
    <section class="page">
      <header class="page-head">
        <p class="eyebrow">Roster</p>
        <h2>Your Digimon</h2>
        <p>Pick up to {{ maxSquad }} for your squad, raise them, and digivolve them along real evolution lines.</p>
      </header>

      <!-- Squad slots -->
      <article class="squad panel panel--glow">
        <div class="squad__head">
          <span class="eyebrow">Squad · {{ squad().length }}/{{ maxSquad }}</span>
          <span class="squad__power">⚡ {{ squadPower() }}</span>
        </div>
        <div class="squad__slots">
          @for (m of squad(); track m.uid) {
            @if (entryOf(m); as e) {
              <a class="slot" [routerLink]="['/roster', m.uid]">
                @if (m.uid === partnerUid()) {
                  <span class="slot__star" title="Partner">★</span>
                }
                <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" [size]="76" />
                <strong>{{ name(m) }}</strong>
                <span>Lv {{ m.level }}</span>
              </a>
            }
          }
          @for (s of emptySlots(); track s) {
            <div class="slot slot--empty">Tap “＋ Squad” on a Digimon</div>
          }
        </div>
      </article>

      <div class="tabs" role="tablist">
        <button role="tab" type="button" [attr.aria-selected]="tab() === 'roster'" (click)="tab.set('roster')">
          Roster <span class="count">{{ roster().length }}</span>
        </button>
        <button role="tab" type="button" [attr.aria-selected]="tab() === 'fragments'" (click)="tab.set('fragments')">
          Fragments
          @if (readyCount()) {
            <span class="count count--hot">{{ readyCount() }} ready</span>
          }
        </button>
        <span class="spacer"></span>
        @if (eggs() > 0) {
          <button class="btn btn--gold btn--sm" type="button" (click)="hatchEgg()">🥚 Hatch egg ({{ eggs() }})</button>
        }
      </div>

      @if (tab() === 'roster') {
        <div class="row sort">
          @for (s of sorts; track s.id) {
            <button class="chip" type="button" [attr.aria-pressed]="sort() === s.id" (click)="sort.set(s.id)">{{ s.label }}</button>
          }
        </div>
        <div class="grid-auto" style="--min: 160px">
          @for (m of sortedRoster(); track m.uid) {
            @if (entryOf(m); as e) {
              <div class="r-card">
                <a [routerLink]="['/roster', m.uid]" class="r-card__link" [attr.aria-label]="name(m) + ', level ' + m.level">
                  <digi-dex-card [entry]="e" state="owned" [badge]="evoReady(m) ? '✨ EVOLVE' : 'Lv ' + m.level" />
                </a>
                <div class="r-card__bar">
                  <span class="r-card__name">{{ name(m) }}</span>
                  <button
                    class="chip"
                    type="button"
                    [attr.aria-pressed]="inSquad(m)"
                    [disabled]="!inSquad(m) && squad().length >= maxSquad"
                    (click)="toggleSquad(m)"
                  >
                    {{ inSquad(m) ? '✓ Squad' : '＋ Squad' }}
                  </button>
                </div>
              </div>
            }
          }
        </div>
      } @else {
        @if (fragmentList().length === 0) {
          <div class="empty-note">No fragments yet. Win battles, play the arcade and scan wild signals to collect data.</div>
        } @else {
          <div class="frags">
            @for (f of fragmentList(); track f.entry.id) {
              <article class="frag panel" [class.frag--ready]="f.ready">
                <digi-sprite [dexId]="f.entry.id" [image]="f.entry.image" [alt]="f.entry.name" [size]="64" />
                <div class="frag__body">
                  <strong>{{ f.entry.name }}</strong>
                  <small>{{ f.owned ? 'Owned · extra copy' : f.entry.level }}</small>
                  <div class="meter" [style.--value]="f.pct + '%'" style="--meter: var(--color-accent-500)"></div>
                  <small>{{ f.count }} / {{ f.cost }} fragments</small>
                </div>
                <button class="btn btn--sm" [class.btn--gold]="f.ready" type="button" [disabled]="!f.ready" (click)="digitize(f.entry)">
                  🧩 Digitize
                </button>
              </article>
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    .squad {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .squad__head {
      display: flex;
      justify-content: space-between;
    }
    .squad__power {
      font-family: var(--font-display);
      font-weight: 700;
      color: var(--color-accent-500);
    }
    .squad__slots {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: var(--space-3);
    }
    .slot {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: var(--space-3) var(--space-2);
      border-radius: var(--radius-md);
      background: var(--color-surface-glass);
      border: 1px solid var(--border-soft);
      color: var(--text-main);
      text-align: center;
      min-width: 0;
    }
    .slot strong {
      font-family: var(--font-display);
      font-size: var(--text-sm);
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .slot span {
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
    .slot__star {
      position: absolute;
      top: 6px;
      left: 8px;
      color: var(--color-accent-500) !important;
      font-size: 1rem !important;
      text-shadow: 0 0 8px var(--color-accent-500);
    }
    .slot--empty {
      justify-content: center;
      min-height: 130px;
      border-style: dashed;
      color: var(--text-soft);
      font-size: var(--text-2xs);
    }
    .tabs {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      border-bottom: 1px solid var(--border-soft);
    }
    .tabs [role='tab'] {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: var(--space-3) var(--space-2);
      border: 0;
      border-bottom: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      font-family: var(--font-display);
      font-weight: 700;
      font-size: var(--text-base);
      cursor: pointer;
    }
    .tabs [aria-selected='true'] {
      color: var(--text-main);
      border-bottom-color: var(--color-primary-500);
    }
    .count {
      padding: 1px 8px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-700);
      font-size: var(--text-2xs);
    }
    .count--hot {
      background: var(--color-accent-500);
      color: #1b1200;
    }
    .sort {
      gap: var(--space-2);
    }
    .r-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .r-card__link {
      color: inherit;
    }
    .r-card__bar {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .r-card__name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .frags {
      display: grid;
      gap: var(--space-3);
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    }
    .frag {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3);
    }
    .frag--ready {
      border-color: color-mix(in srgb, var(--color-accent-500) 55%, transparent);
      box-shadow: var(--shadow-card), 0 0 30px -14px var(--color-accent-500);
    }
    .frag__body {
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
      min-width: 0;
    }
    .frag__body strong {
      font-family: var(--font-display);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .frag__body small {
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
  `,
})
export class RosterPage {
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly cinematic = inject(CinematicService);
  private readonly sound = inject(SoundService);

  protected readonly maxSquad = MAX_SQUAD;
  protected readonly tab = signal<Tab>('roster');
  protected readonly sort = signal<SortKey>('level');
  protected readonly sorts: { id: SortKey; label: string }[] = [
    { id: 'level', label: 'Level' },
    { id: 'power', label: 'Power' },
    { id: 'recent', label: 'Newest' },
    { id: 'name', label: 'Name' },
  ];
  protected readonly roster = this.game.roster;
  protected readonly squad = this.game.squad;
  protected readonly partnerUid = computed(() => this.game.partner()?.uid ?? null);
  protected readonly eggs = computed(() => this.game.items()['digi-egg'] ?? 0);
  protected readonly emptySlots = computed(() => Array.from({ length: Math.max(0, MAX_SQUAD - this.squad().length) }, (_, i) => i));
  protected readonly squadPower = computed(() =>
    this.squad().reduce((s, m) => {
      const e = this.entryOf(m);
      return s + (e ? combatPower(e, m.level) : 0);
    }, 0),
  );

  protected readonly sortedRoster = computed(() => {
    const list = [...this.roster()];
    switch (this.sort()) {
      case 'level':
        return list.sort((a, b) => b.level - a.level);
      case 'recent':
        return list.sort((a, b) => b.obtainedAt - a.obtainedAt);
      case 'name':
        return list.sort((a, b) => this.name(a).localeCompare(this.name(b)));
      case 'power':
        return list.sort((a, b) => this.power(b) - this.power(a));
    }
  });

  protected readonly fragmentList = computed(() => {
    const index = this.dex.index();
    if (!index) return [];
    const save = this.game.save();
    return Object.entries(save.dex)
      .filter(([, p]) => p.f > 0)
      .map(([id, p]) => {
        const entry = index.byId.get(Number(id)) as DexEntry;
        const cost = this.game.digitizeCost(Number(id));
        return { entry, count: p.f, cost, owned: !!p.o, ready: p.f >= cost, pct: Math.min(100, Math.round((p.f / cost) * 100)) };
      })
      .filter((f) => !!f.entry)
      .sort((a, b) => Number(b.ready) - Number(a.ready) || b.pct - a.pct);
  });
  protected readonly readyCount = computed(() => this.fragmentList().filter((f) => f.ready).length);

  protected entryOf(m: OwnedDigimon): DexEntry | undefined {
    return this.dex.get(m.dexId);
  }

  protected name(m: OwnedDigimon): string {
    return this.game.displayName(m);
  }

  protected power(m: OwnedDigimon): number {
    const e = this.entryOf(m);
    return e ? combatPower(e, m.level) : 0;
  }

  protected inSquad(m: OwnedDigimon): boolean {
    return this.squad().some((s) => s.uid === m.uid);
  }

  protected evoReady(m: OwnedDigimon): boolean {
    const index = this.dex.index();
    return !!index && evolutionOptions(index, this.game.save(), m).some((o) => o.ready);
  }

  protected toggleSquad(m: OwnedDigimon): void {
    this.game.toggleSquad(m.uid);
    this.sound.play('select');
  }

  protected async digitize(entry: DexEntry): Promise<void> {
    if (!this.game.digitize(entry.id)) return;
    await this.cinematic.play({ kind: 'digitize', to: entry });
    await this.progress.syncAchievements();
  }

  protected async hatchEgg(): Promise<void> {
    const index = this.dex.index();
    if (!index || !this.game.useItem('digi-egg')) return;
    const babies = byTier(index, 0).filter((b) => b.next.length > 0);
    const unowned = babies.filter((b) => !this.game.isOwned(b.id));
    const pool = unowned.length ? unowned : babies;
    const baby = pool[Math.floor(Math.random() * pool.length)];
    this.game.addDigimon(baby.id, 'hatch');
    const colors = ['#ffc23d', '#4cc9ff', '#ff5fd2', '#3dffa8', '#b57bff'];
    await this.cinematic.play({ kind: 'hatch', to: baby, egg: colors[baby.id % colors.length] });
    await this.progress.syncAchievements();
  }
}
