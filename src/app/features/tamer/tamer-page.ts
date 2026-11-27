import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlayerService } from '../../core/player/player.service';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { SoundService } from '../../core/feedback/sound.service';
import { TamerAvatar } from '../../design-system/components/tamer-avatar';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { DigiHoloCard } from '../../design-system/components/digi-holo-card';
import { ACHIEVEMENTS, CATEGORY_LABELS, evaluateAchievements, type AchievementCategory } from '../../game/progression/achievements';

const SEAL_NAMES = ['', 'Bronze', 'Silver', 'Gold'];

@Component({
  selector: 'app-tamer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TamerAvatar, DigiSprite, DigiHoloCard],
  template: `
    <section class="page">
      <!-- Trainer card -->
      <digi-holo-card class="tc-wrap" rarity="legendary" [attribute]="partner()?.attribute ?? 'Unknown'" [tilt]="8">
        <div class="tc">
          <div class="tc__top">
            <digi-tamer-avatar [seed]="profile().avatarSeed" [name]="profile().tamerName" [size]="64" />
            <div class="tc__id">
              <span class="eyebrow">Tamer license</span>
              <h2 class="tc__name">{{ profile().tamerName }}</h2>
              <span class="tc__title">{{ profile().title }}</span>
            </div>
            <div class="tc__rank">
              <strong>{{ rank().level }}</strong>
              <span>RANK</span>
            </div>
          </div>
          <div class="meter tc__xp" [style.--value]="rank().progress * 100 + '%'"></div>
          <div class="tc__body">
            @if (partner(); as p) {
              <digi-sprite class="tc__partner" [dexId]="p.id" [image]="p.image" [alt]="p.name" [size]="120" />
            }
            <dl class="tc__stats">
              <div><dt>Dex owned</dt><dd>{{ owned() }}</dd></div>
              <div><dt>Seen</dt><dd>{{ seen() }}</dd></div>
              <div><dt>Wins</dt><dd>{{ stats().battlesWon }}</dd></div>
              <div><dt>Digivolutions</dt><dd>{{ stats().digivolutions }}</dd></div>
              <div><dt>Gates cleared</dt><dd>{{ stats().runsCleared }}</dd></div>
              <div><dt>Streak</dt><dd>🔥 {{ profile().streak }}</dd></div>
            </dl>
          </div>
          <div class="tc__foot">
            <span>ID {{ (profile().avatarSeed + '').padStart(6, '0') }}</span>
            <span>{{ unlocked() }}/{{ total }} achievements</span>
            <span>Since {{ since() }}</span>
          </div>
        </div>
      </digi-holo-card>

      <div class="row">
        <a class="btn btn--ghost btn--sm" routerLink="/settings">⚙️ Settings</a>
        <a class="btn btn--ghost btn--sm" routerLink="/shop">💠 Nexus Exchange</a>
      </div>

      <!-- Titles -->
      <article class="panel">
        <h3 class="section-title">Titles</h3>
        <div class="chips">
          @for (t of profile().unlockedTitles; track t) {
            <button class="chip" type="button" [attr.aria-pressed]="profile().title === t" (click)="equip(t)">{{ t }}</button>
          }
        </div>
      </article>

      <!-- Field seals -->
      <article class="panel">
        <h3 class="section-title">Field Seals</h3>
        <p class="soft">Own 25% / 50% / 100% of a field’s Digimon to earn Bronze, Silver and Gold seals.</p>
        <div class="seals">
          @for (s of seals(); track s.fieldId) {
            <div class="seal" [attr.data-level]="s.level">
              <span class="seal__badge">
                @if (s.image) {
                  <img [src]="s.image" [alt]="s.name" width="48" height="48" loading="lazy" />
                }
              </span>
              <strong>{{ s.name }}</strong>
              <small>{{ s.owned }}/{{ s.total }} · {{ sealName(s.level) || 'No seal' }}</small>
              <div class="meter" [style.--value]="(s.owned / s.total) * 100 + '%'"></div>
            </div>
          }
        </div>
      </article>

      <!-- Achievements -->
      <article class="panel">
        <div class="ach-head">
          <h3 class="section-title">Achievements</h3>
          <span class="chip chip--gold">{{ unlocked() }}/{{ total }}</span>
        </div>
        <div class="chips">
          <button class="chip" type="button" [attr.aria-pressed]="cat() === null" (click)="cat.set(null)">All</button>
          @for (c of categories; track c.id) {
            <button class="chip" type="button" [attr.aria-pressed]="cat() === c.id" (click)="cat.set(c.id)">{{ c.label }}</button>
          }
        </div>
        <div class="achs">
          @for (a of achievements(); track a.def.id) {
            <div class="ach" [class.ach--done]="a.unlocked">
              <span class="ach__icon">{{ a.def.icon }}</span>
              <div class="ach__body">
                <strong>{{ a.def.title }}</strong>
                <small>{{ a.def.description }}</small>
                <div class="meter" [style.--value]="a.ratio * 100 + '%'" [style.--meter]="a.unlocked ? 'var(--color-accent-500)' : 'var(--color-primary-500)'"></div>
              </div>
              <span class="ach__reward">
                @if (a.unlocked) {
                  ✓
                } @else {
                  {{ a.current }}/{{ a.target }}
                }
              </span>
            </div>
          }
        </div>
      </article>
    </section>
  `,
  styles: `
    .tc-wrap {
      max-width: 560px;
      width: 100%;
      margin: 0 auto;
    }
    .tc {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      padding: var(--space-5);
      background: radial-gradient(120% 80% at 0% 0%, rgba(255, 194, 61, 0.14), transparent 50%);
    }
    .tc__top {
      display: flex;
      align-items: center;
      gap: var(--space-4);
    }
    .tc__id {
      flex: 1;
      min-width: 0;
    }
    .tc__name {
      margin: 0;
      font-size: var(--text-2xl);
    }
    .tc__title {
      color: var(--color-accent-500);
      font-weight: 600;
      font-size: var(--text-sm);
    }
    .tc__rank {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-md);
      background: rgba(255, 194, 61, 0.12);
      border: 1px solid rgba(255, 194, 61, 0.4);
    }
    .tc__rank strong {
      font-family: var(--font-display);
      font-size: var(--text-2xl);
      line-height: 1;
      color: var(--color-accent-500);
    }
    .tc__rank span {
      font-family: var(--font-pixel);
      font-size: 0.5rem;
      letter-spacing: 0.15em;
    }
    .tc__body {
      display: flex;
      align-items: center;
      gap: var(--space-4);
    }
    .tc__partner {
      animation: float-bob 4s ease-in-out infinite;
    }
    .tc__stats {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: var(--space-2) var(--space-4);
      margin: 0;
    }
    .tc__stats div {
      display: flex;
      flex-direction: column-reverse;
    }
    .tc__stats dt {
      font-family: var(--font-pixel);
      font-size: 0.5rem;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--text-soft);
    }
    .tc__stats dd {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-lg);
      font-weight: 700;
    }
    .tc__foot {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
      font-family: var(--font-pixel);
      font-size: 0.5rem;
      letter-spacing: 0.08em;
      color: var(--text-soft);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-top: var(--space-2);
    }
    .seals {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: var(--space-3);
      margin-top: var(--space-3);
    }
    .seal {
      --s: rgba(255, 255, 255, 0.15);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: var(--space-3);
      border-radius: var(--radius-md);
      background: var(--color-surface-glass);
      border: 1px solid var(--border-soft);
      text-align: center;
    }
    .seal strong {
      font-size: var(--text-sm);
    }
    .seal small {
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
    .seal .meter {
      width: 100%;
      height: 5px;
    }
    .seal__badge {
      display: grid;
      place-items: center;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 4px var(--s);
      filter: grayscale(1) opacity(0.5);
    }
    .seal__badge img {
      border-radius: 50%;
    }
    .seal[data-level='1'] { --s: #cd7f32; }
    .seal[data-level='2'] { --s: #c0c8d8; }
    .seal[data-level='3'] { --s: #ffc23d; }
    .seal:not([data-level='0']) .seal__badge {
      filter: none;
      box-shadow: 0 0 0 4px var(--s), 0 0 22px var(--s);
    }
    .ach-head {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .ach-head .section-title {
      flex: 1;
    }
    .achs {
      display: grid;
      gap: var(--space-2);
      margin-top: var(--space-3);
    }
    @media (min-width: 900px) {
      .achs {
        grid-template-columns: 1fr 1fr;
      }
    }
    .ach {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3);
      border-radius: var(--radius-md);
      background: var(--color-surface-glass);
      border: 1px solid var(--border-soft);
      opacity: 0.75;
    }
    .ach--done {
      opacity: 1;
      border-color: rgba(255, 194, 61, 0.4);
      background: rgba(255, 194, 61, 0.06);
    }
    .ach__icon {
      font-size: 1.6rem;
      filter: grayscale(1);
    }
    .ach--done .ach__icon {
      filter: none;
    }
    .ach__body {
      display: flex;
      flex-direction: column;
      gap: 3px;
      flex: 1;
      min-width: 0;
    }
    .ach__body strong {
      font-family: var(--font-display);
    }
    .ach__body small {
      font-size: var(--text-2xs);
      color: var(--text-muted);
    }
    .ach__body .meter {
      height: 5px;
    }
    .ach__reward {
      font-family: var(--font-pixel);
      font-size: 0.6rem;
      color: var(--color-accent-500);
    }
  `,
})
export class TamerPage {
  private readonly player = inject(PlayerService);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly dex = inject(DexIndexService);
  private readonly sound = inject(SoundService);

  protected readonly profile = this.player.profile;
  protected readonly rank = this.player.rank;
  protected readonly partner = this.game.partnerEntry;
  protected readonly stats = this.game.stats;
  protected readonly owned = this.game.ownedCount;
  protected readonly seen = this.game.seenCount;
  protected readonly seals = this.progress.fieldSeals;
  protected readonly total = ACHIEVEMENTS.length;
  protected readonly cat = signal<AchievementCategory | null>(null);
  protected readonly categories = (Object.keys(CATEGORY_LABELS) as AchievementCategory[]).map((id) => ({ id, label: CATEGORY_LABELS[id] }));

  protected readonly allProgress = computed(() =>
    evaluateAchievements(this.progress.facts(), {
      level: this.rank().level,
      streak: this.profile().streak,
      lifetimeBits: this.profile().lifetimeBits,
    }),
  );
  protected readonly achievements = computed(() => {
    const c = this.cat();
    return this.allProgress()
      .filter((a) => !c || a.def.category === c)
      .sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.ratio - a.ratio);
  });
  protected readonly unlocked = computed(() => this.player.unlockedAchievementIds().size);
  protected readonly since = computed(() => new Date(this.profile().createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));

  constructor() {
    void this.dex.load().then(() => this.progress.syncAchievements());
  }

  protected sealName(level: number): string {
    return SEAL_NAMES[level];
  }

  protected async equip(title: string): Promise<void> {
    await this.player.equipTitle(title);
    this.sound.play('select');
  }
}
