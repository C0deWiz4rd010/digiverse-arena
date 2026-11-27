import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { TIER_LABELS, rarityOf, type DexEntry } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { SoundService } from '../../core/feedback/sound.service';
import { ToastService } from '../../core/feedback/toast.service';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { DigiStatRadar } from '../../design-system/components/digi-stat-radar';
import { evolutionOptions, type EvolutionOption } from '../../game/evolution/digivolve';
import { MAX_LEVEL, xpToNext } from '../../game/model/save';
import { ELEMENT_ICONS, combatPower, combatStats, skillsFor } from '../../game/model/stats';

@Component({
  selector: 'app-partner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite, DigiStatRadar],
  template: `
    @if (owned() && entry(); as e) {
      <section class="page partner" [attr.data-attr]="e.attribute">
        <nav class="row">
          <a routerLink="/roster" class="btn btn--ghost btn--sm">← Roster</a>
          <span class="spacer"></span>
          <a [routerLink]="['/dex', e.id]" class="btn btn--ghost btn--sm">DigiDex entry</a>
        </nav>

        <header class="p-hero">
          <div class="p-hero__art">
            <span class="p-hero__glow" aria-hidden="true"></span>
            <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" size="min(64vw, 280px)" />
          </div>
          <div class="p-hero__info">
            <p class="eyebrow">{{ isPartner() ? '★ Partner' : 'Roster' }} · {{ rarity() }}</p>
            @if (editing()) {
              <div class="row">
                <label class="sr-only" for="nick">Nickname</label>
                <input id="nick" class="input" maxlength="16" [value]="draft()" (input)="draft.set($any($event.target).value)" (keydown.enter)="saveName()" />
                <button class="btn btn--primary btn--sm" type="button" (click)="saveName()">Save</button>
              </div>
            } @else {
              <h1 class="p-hero__name">
                {{ name() }}
                <button class="edit" type="button" (click)="startEdit()" aria-label="Rename">✎</button>
              </h1>
            }
            @if (owned()!.nickname) {
              <p class="soft">{{ e.name }}</p>
            }
            <div class="row">
              <span class="chip">{{ e.level }} · {{ tierLabel() }}</span>
              <span [class]="'chip chip--' + e.attribute.toLowerCase()">{{ e.attribute }}</span>
              <span class="chip chip--gold">⚡ {{ power() }}</span>
            </div>

            <div class="bars">
              <div>
                <div class="bars__label"><span>Level {{ owned()!.level }}</span><span>{{ xpLabel() }}</span></div>
                <div class="meter" [style.--value]="xpPct() + '%'"></div>
              </div>
              <div>
                <div class="bars__label"><span>Bond</span><span>{{ owned()!.bond }}/100</span></div>
                <div class="meter" style="--meter: var(--color-virus)" [style.--value]="owned()!.bond + '%'"></div>
              </div>
            </div>

            <div class="row">
              @if (!isPartner()) {
                <button class="btn btn--primary btn--sm" type="button" (click)="makePartner()">★ Make partner</button>
              }
              <button class="btn btn--sm" type="button" (click)="toggleSquad()">{{ inSquad() ? '✓ In squad' : '＋ Add to squad' }}</button>
              @if (canRelease()) {
                <button class="btn btn--ghost btn--sm" type="button" (click)="confirmRelease.set(true)">Release</button>
              }
            </div>
          </div>
        </header>

        <!-- Digivolve -->
        <article class="panel evo-panel">
          <h3 class="section-title">Digivolution</h3>
          @if (options().length === 0) {
            <p class="soft">{{ e.tier >= 5 ? 'This Digimon has reached its final form.' : 'No known evolution paths from this form.' }}</p>
          } @else {
            <div class="paths">
              @for (o of options(); track o.target.id) {
                <div class="path" [class.path--ready]="o.ready">
                  <digi-sprite
                    [dexId]="o.target.id"
                    [image]="o.target.image"
                    [alt]="o.known || o.ready ? o.target.name : 'Unknown form'"
                    [mode]="o.known || o.ready ? 'full' : 'silhouette'"
                    [size]="88"
                  />
                  <strong>{{ o.known || o.ready ? o.target.name : '???' }}</strong>
                  <span [class]="'chip chip--' + o.target.attribute.toLowerCase()">{{ o.target.attribute }}</span>
                  <ul class="reqs">
                    @for (r of o.requirements; track r.label) {
                      <li [class.met]="r.met">{{ r.met ? '✓' : '○' }} {{ r.label }}</li>
                    }
                  </ul>
                  @if (o.condition) {
                    <small class="cond">“{{ o.condition }}”</small>
                  }
                  <button class="btn btn--sm" [class.btn--primary]="o.ready" type="button" [disabled]="!o.ready || evolving()" (click)="digivolve(o)">
                    ✨ Digivolve
                  </button>
                </div>
              }
            </div>
          }
          @if (history().length) {
            <div class="history">
              <span class="eyebrow">Evolution history</span>
              <div class="history__line">
                @for (h of history(); track $index) {
                  <digi-sprite [dexId]="h.id" [image]="h.image" [alt]="h.name" [size]="40" />
                  <span aria-hidden="true">→</span>
                }
                <digi-sprite [dexId]="e.id" [image]="e.image" [alt]="e.name" [size]="48" />
              </div>
            </div>
          }
        </article>

        <div class="cols">
          <article class="panel">
            <h3 class="section-title">Stats at Lv {{ owned()!.level }}</h3>
            <digi-stat-radar [stats]="stats()" />
          </article>
          <article class="panel">
            <h3 class="section-title">Moves</h3>
            <ul class="moves">
              @for (s of skills(); track s.id) {
                <li>
                  <span>{{ icons[s.element] }}</span>
                  <strong>{{ s.name }}</strong>
                  <small>{{ s.kind === 'support' ? 'Heal' : 'PWR ' + s.power }}</small>
                </li>
              }
            </ul>
          </article>
        </div>
      </section>

      @if (confirmRelease()) {
        <div class="sheet-backdrop" role="presentation">
          <div class="sheet" role="dialog" aria-modal="true" aria-label="Release Digimon">
            <p class="sheet__icon">👋</p>
            <h3>Release {{ name() }}?</h3>
            <p class="muted">It returns to the Digital World. You keep its DigiDex entry and receive 5 fragments.</p>
            <button class="btn btn--danger btn--block" type="button" (click)="release()">Release</button>
            <button class="btn btn--ghost btn--block" type="button" (click)="confirmRelease.set(false)">Cancel</button>
          </div>
        </div>
      }
    } @else {
      <section class="page"><div class="empty-note">Digimon not found. <a routerLink="/roster">Back to roster</a></div></section>
    }
  `,
  styles: `
    .p-hero {
      display: grid;
      gap: var(--space-6);
      align-items: center;
    }
    @media (min-width: 768px) {
      .p-hero {
        grid-template-columns: minmax(240px, 340px) 1fr;
      }
    }
    .p-hero__art {
      position: relative;
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      border-radius: var(--radius-xl);
      background: linear-gradient(170deg, var(--color-bg-700), var(--color-bg-900));
      box-shadow: var(--shadow-card);
      overflow: hidden;
    }
    .p-hero__art digi-sprite {
      position: relative;
      animation: float-bob 4s ease-in-out infinite;
    }
    .p-hero__glow {
      position: absolute;
      inset: 15%;
      border-radius: 50%;
      background: radial-gradient(circle, color-mix(in srgb, var(--color-primary-500) 35%, transparent), transparent 70%);
    }
    .p-hero__info {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .p-hero__name {
      margin: 0;
      font-size: var(--text-3xl);
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .edit {
      border: 0;
      background: none;
      color: var(--text-soft);
      font-size: 1.2rem;
      cursor: pointer;
    }
    .bars {
      display: grid;
      gap: var(--space-3);
    }
    .bars__label {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .evo-panel {
      border-color: color-mix(in srgb, var(--color-secondary-500) 40%, transparent);
    }
    .paths {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      gap: var(--space-3);
      margin-top: var(--space-3);
    }
    .path {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-4) var(--space-3);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-soft);
      background: var(--color-surface-glass);
      text-align: center;
    }
    .path strong {
      font-family: var(--font-display);
    }
    .path--ready {
      border-color: var(--color-primary-500);
      box-shadow: 0 0 30px -12px var(--color-primary-glow);
      background: color-mix(in srgb, var(--color-primary-500) 8%, var(--color-surface-glass));
    }
    .reqs {
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--text-xs);
      color: var(--text-soft);
    }
    .reqs .met {
      color: var(--color-success-500);
    }
    .cond {
      font-size: var(--text-2xs);
      color: var(--text-soft);
      font-style: italic;
    }
    .history {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin-top: var(--space-5);
    }
    .history__line {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex-wrap: wrap;
      color: var(--text-soft);
    }
    .cols {
      display: grid;
      gap: var(--space-5);
    }
    @media (min-width: 1024px) {
      .cols {
        grid-template-columns: 1fr 1fr;
      }
    }
    digi-stat-radar {
      margin: 0 auto;
    }
    .moves {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .moves li {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3);
      border-radius: var(--radius-md);
      background: var(--color-surface-glass);
    }
    .moves strong {
      flex: 1;
      font-family: var(--font-display);
    }
    .moves small {
      color: var(--text-muted);
    }
  `,
})
export class PartnerPage {
  private readonly router = inject(Router);
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly cinematic = inject(CinematicService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);

  readonly uid = input.required<string>();

  protected readonly icons = ELEMENT_ICONS;
  protected readonly editing = signal(false);
  protected readonly draft = signal('');
  protected readonly evolving = signal(false);
  protected readonly confirmRelease = signal(false);

  protected readonly owned = computed(() => this.game.roster().find((r) => r.uid === this.uid()) ?? null);
  protected readonly entry = computed(() => {
    const o = this.owned();
    return o ? (this.dex.index()?.byId.get(o.dexId) ?? null) : null;
  });
  protected readonly name = computed(() => (this.owned() ? this.game.displayName(this.owned()!) : ''));
  protected readonly isPartner = computed(() => this.game.partner()?.uid === this.uid());
  protected readonly inSquad = computed(() => this.game.squad().some((m) => m.uid === this.uid()));
  protected readonly canRelease = computed(() => this.game.roster().length > 1 && !this.isPartner());
  protected readonly rarity = computed(() => (this.entry() ? rarityOf(this.entry()!) : ''));
  protected readonly tierLabel = computed(() => (this.entry() ? TIER_LABELS[this.entry()!.tier] : ''));
  protected readonly stats = computed(() => combatStats(this.entry()!, this.owned()!.level));
  protected readonly power = computed(() => (this.entry() && this.owned() ? combatPower(this.entry()!, this.owned()!.level) : 0));
  protected readonly skills = computed(() => (this.entry() ? skillsFor(this.entry()!) : []));
  protected readonly xpPct = computed(() => {
    const o = this.owned();
    return o ? (o.level >= MAX_LEVEL ? 100 : Math.round((o.xp / xpToNext(o.level)) * 100)) : 0;
  });
  protected readonly xpLabel = computed(() => {
    const o = this.owned();
    return o ? (o.level >= MAX_LEVEL ? 'MAX' : `${o.xp}/${xpToNext(o.level)} XP`) : '';
  });
  protected readonly options = computed<EvolutionOption[]>(() => {
    const index = this.dex.index();
    const o = this.owned();
    return index && o ? evolutionOptions(index, this.game.save(), o) : [];
  });
  protected readonly history = computed(() =>
    (this.owned()?.history ?? []).map((id) => this.dex.get(id)).filter((e): e is DexEntry => !!e),
  );

  protected startEdit(): void {
    this.draft.set(this.owned()?.nickname || '');
    this.editing.set(true);
  }

  protected saveName(): void {
    this.game.rename(this.uid(), this.draft());
    this.editing.set(false);
  }

  protected makePartner(): void {
    this.game.setPartner(this.uid());
    this.sound.play('success');
    this.toasts.success('New partner!', `${this.name()} is now your partner.`, '★');
  }

  protected toggleSquad(): void {
    this.game.toggleSquad(this.uid());
    this.sound.play('select');
  }

  protected async digivolve(option: EvolutionOption): Promise<void> {
    const from = this.entry();
    const o = this.owned();
    if (!from || !o || !option.ready) return;
    this.evolving.set(true);
    const nickname = o.nickname || from.name;
    const result = this.game.digivolve(o.uid, option.target.id);
    if (result) {
      await this.cinematic.play({ kind: 'digivolve', from, to: result, nickname });
      await this.progress.syncAchievements();
    }
    this.evolving.set(false);
  }

  protected async release(): Promise<void> {
    const o = this.owned();
    if (!o) return;
    const dexId = o.dexId;
    this.game.release(o.uid);
    this.game.addFragments([dexId], 5);
    this.confirmRelease.set(false);
    void this.router.navigate(['/roster']);
  }
}
