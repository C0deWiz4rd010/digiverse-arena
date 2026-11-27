import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  OnDestroy,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { TIER_LABELS, normalizeName, type AttributeName, type DexEntry } from '../../core/dex/dex-index';
import { GameService } from '../../core/game/game.service';
import { DexCard } from '../../design-system/components/dex-card';
import type { HoloState } from '../../design-system/components/digi-holo-card';

type StateFilter = 'all' | 'owned' | 'seen' | 'unknown';
type SortKey = 'id' | 'name' | 'stage' | 'year';

const PAGE = 48;
const SPOILER_KEY = 'digiverse-dex-spoilers';
const ATTRS: AttributeName[] = ['Vaccine', 'Data', 'Virus', 'Free', 'Variable', 'Unknown'];

@Component({
  selector: 'app-dex',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DexCard],
  template: `
    <section class="page">
      <header class="dex-head">
        <div class="page-head">
          <p class="eyebrow">DigiDex</p>
          <h2>Every Digimon. Catch 'em by data.</h2>
          <p>Discover Digimon in Gates, the arcade and wild signals. Collect 10 fragments to digitize one.</p>
        </div>
        <div class="dex-progress panel">
          <div class="dex-ring" [style.--p]="ownedPct()">
            <strong>{{ ownedPct() }}%</strong>
            <span>owned</span>
          </div>
          <dl class="dex-nums">
            <div><dt>Owned</dt><dd>{{ owned() }}</dd></div>
            <div><dt>Seen</dt><dd>{{ seen() }}</dd></div>
            <div><dt>Total</dt><dd>{{ total() }}</dd></div>
          </dl>
        </div>
      </header>

      <div class="toolbar">
        <label class="search">
          <span class="search__icon" aria-hidden="true">⌕</span>
          <span class="sr-only">Search Digimon</span>
          <input
            class="input search__input"
            type="search"
            placeholder="Search 1,488 Digimon…"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
          />
        </label>
        <select class="input select" aria-label="Sort" [value]="sort()" (change)="sort.set($any($event.target).value)">
          <option value="id">No. ↑</option>
          <option value="name">Name A–Z</option>
          <option value="stage">Stage</option>
          <option value="year">Debut year</option>
        </select>
        <button class="btn btn--ghost btn--sm spoil" type="button" [attr.aria-pressed]="spoilers()" (click)="toggleSpoilers()">
          {{ spoilers() ? '👁 Spoilers on' : '🙈 Spoilers off' }}
        </button>
      </div>

      <div class="filters" role="group" aria-label="Filters">
        <div class="chips">
          @for (s of states; track s.id) {
            <button type="button" class="chip" [attr.aria-pressed]="state() === s.id" (click)="state.set(s.id)">{{ s.label }}</button>
          }
        </div>
        <div class="chips">
          @for (t of tiers; track t.tier) {
            <button type="button" class="chip" [attr.aria-pressed]="tier() === t.tier" (click)="toggleTier(t.tier)">{{ t.label }}</button>
          }
        </div>
        <div class="chips">
          @for (a of attrs; track a) {
            <button type="button" [class]="'chip chip--' + a.toLowerCase()" [attr.aria-pressed]="attribute() === a" (click)="toggleAttr(a)">{{ a }}</button>
          }
          <button type="button" class="chip chip--gold" [attr.aria-pressed]="xOnly()" (click)="xOnly.set(!xOnly())">X-Antibody</button>
        </div>
        <div class="chips chips--fields">
          @for (f of fields(); track f.id) {
            <button type="button" class="chip chip--field" [attr.aria-pressed]="field() === f.id" (click)="toggleField(f.id)">
              @if (f.image) {
                <img [src]="f.image" alt="" width="18" height="18" loading="lazy" />
              }
              {{ f.name }}
            </button>
          }
        </div>
      </div>

      <p class="result-count">
        <strong>{{ filtered().length }}</strong> Digimon
        @if (hasFilters()) {
          <button type="button" class="link" (click)="reset()">Clear filters</button>
        }
      </p>

      @if (!ready()) {
        <div class="grid-auto" style="--min: 150px">
          @for (n of skeleton; track n) {
            <div class="skeleton-card"></div>
          }
        </div>
      } @else if (filtered().length === 0) {
        <div class="empty-note">No Digimon match these filters.</div>
      } @else {
        <div class="grid-auto dex-grid" style="--min: 150px">
          @for (e of visible(); track e.id) {
            <a class="dex-link" [routerLink]="['/dex', e.id]" [attr.aria-label]="label(e)">
              <digi-dex-card [entry]="e" [state]="stateOf(e)" [spoilers]="spoilers()" [badge]="badgeOf(e)" />
            </a>
          }
        </div>
        @if (visible().length < filtered().length) {
          <div class="sentinel" #sentinel>
            <button class="btn btn--ghost" type="button" (click)="more()">Load more</button>
          </div>
        }
      }
    </section>
  `,
  styles: `
    .dex-head {
      display: grid;
      gap: var(--space-4);
      align-items: end;
    }
    @media (min-width: 768px) {
      .dex-head {
        grid-template-columns: 1fr auto;
      }
    }
    .dex-progress {
      display: flex;
      align-items: center;
      gap: var(--space-5);
      padding: var(--space-4) var(--space-5);
    }
    .dex-ring {
      --p: 0;
      display: grid;
      place-items: center;
      align-content: center;
      width: 84px;
      height: 84px;
      border-radius: 50%;
      background:
        radial-gradient(closest-side, var(--color-bg-900) 78%, transparent 80%),
        conic-gradient(var(--color-primary-500) calc(var(--p) * 1%), rgba(255, 255, 255, 0.08) 0);
      box-shadow: 0 0 24px -8px var(--color-primary-glow);
    }
    .dex-ring strong {
      font-family: var(--font-display);
      font-size: var(--text-lg);
      line-height: 1;
    }
    .dex-ring span {
      font-size: var(--text-2xs);
      color: var(--text-soft);
    }
    .dex-nums {
      display: flex;
      gap: var(--space-5);
      margin: 0;
    }
    .dex-nums div {
      display: flex;
      flex-direction: column-reverse;
    }
    .dex-nums dt {
      font-family: var(--font-pixel);
      font-size: 0.58rem;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--text-soft);
    }
    .dex-nums dd {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: 700;
    }
    .toolbar {
      position: sticky;
      top: calc(var(--topbar-height) + env(safe-area-inset-top));
      z-index: 5;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--space-2);
      padding: var(--space-2) 0;
      background: linear-gradient(var(--color-bg-950) 70%, transparent);
    }
    @media (min-width: 640px) {
      .toolbar {
        grid-template-columns: 1fr auto auto;
      }
    }
    .search {
      position: relative;
      grid-column: 1 / -1;
    }
    @media (min-width: 640px) {
      .search {
        grid-column: auto;
      }
    }
    .search__icon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 1.2rem;
      color: var(--text-soft);
    }
    .search__input {
      padding-left: 40px;
    }
    .select {
      width: auto;
      appearance: none;
      padding-right: var(--space-6);
      background-image: linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
        linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
      background-position: calc(100% - 16px) 50%, calc(100% - 11px) 50%;
      background-size: 5px 5px;
      background-repeat: no-repeat;
    }
    .spoil {
      min-height: 46px;
    }
    .filters {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .chips {
      display: flex;
      gap: var(--space-2);
      overflow-x: auto;
      padding-bottom: 2px;
      scrollbar-width: none;
    }
    .chip--field img {
      border-radius: 4px;
    }
    .result-count {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-sm);
    }
    .link {
      border: 0;
      background: none;
      color: var(--color-primary-400);
      cursor: pointer;
      font-size: var(--text-sm);
    }
    .dex-link {
      display: block;
      color: inherit;
      border-radius: var(--radius-lg);
    }
    .dex-grid {
      content-visibility: auto;
    }
    .skeleton-card {
      aspect-ratio: 0.72;
      border-radius: var(--radius-lg);
      background: linear-gradient(100deg, var(--color-surface-800) 40%, var(--color-surface-700) 50%, var(--color-surface-800) 60%);
      background-size: 200% 100%;
      animation: shimmer 1.4s linear infinite;
    }
    .sentinel {
      display: grid;
      place-items: center;
      padding: var(--space-6);
    }
  `,
})
export class DexPage implements OnDestroy {
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private observer: IntersectionObserver | null = null;

  protected readonly states: { id: StateFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'owned', label: '✦ Owned' },
    { id: 'seen', label: '◉ Seen' },
    { id: 'unknown', label: '? Unknown' },
  ];
  protected readonly tiers = TIER_LABELS.map((label, tier) => ({ tier, label }));
  protected readonly attrs = ATTRS;
  protected readonly skeleton = Array.from({ length: 12 }, (_, i) => i);

  protected readonly query = signal('');
  protected readonly state = signal<StateFilter>('all');
  protected readonly tier = signal<number | null>(null);
  protected readonly attribute = signal<AttributeName | null>(null);
  protected readonly field = signal<number | null>(null);
  protected readonly xOnly = signal(false);
  protected readonly sort = signal<SortKey>('id');
  protected readonly limit = signal(PAGE);
  protected readonly spoilers = signal(readSpoilers());

  protected readonly ready = this.dex.ready;
  protected readonly total = this.dex.total;
  protected readonly owned = this.game.ownedCount;
  protected readonly seen = this.game.seenCount;
  protected readonly ownedPct = computed(() => (this.total() ? Math.round((this.owned() / this.total()) * 100) : 0));
  protected readonly fields = computed(() => (this.dex.index()?.fields ?? []).filter((f) => f.name !== 'Unknown'));

  protected readonly hasFilters = computed(
    () =>
      !!this.query() || this.state() !== 'all' || this.tier() !== null || !!this.attribute() || this.field() !== null || this.xOnly(),
  );

  protected readonly filtered = computed(() => {
    const index = this.dex.index();
    if (!index) return [];
    const save = this.game.save();
    const q = normalizeName(this.query());
    const state = this.state();
    const tier = this.tier();
    const attr = this.attribute();
    const field = this.field();
    const x = this.xOnly();
    const spoil = this.spoilers();
    const list = index.entries.filter((e) => {
      const progress = save.dex[e.id];
      if (state === 'owned' && !progress?.o) return false;
      if (state === 'seen' && (!progress || progress.o)) return false;
      if (state === 'unknown' && progress) return false;
      if (tier !== null && (e.tier !== tier || e.level === null)) return false;
      if (attr && e.attribute !== attr) return false;
      if (field !== null && !e.fields.includes(field)) return false;
      if (x && !e.xAntibody) return false;
      // Searching by name only finds discovered Digimon unless spoilers are on.
      if (q && !(normalizeName(e.name).includes(q) && (spoil || progress))) return false;
      return true;
    });
    const sort = this.sort();
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'stage') list.sort((a, b) => a.tier - b.tier || a.id - b.id);
    else if (sort === 'year') list.sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id);
    return list;
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  constructor() {
    afterNextRender(() => {
      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) this.more();
        },
        { rootMargin: '600px' },
      );
      this.observeSentinel();
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  protected more(): void {
    this.limit.update((l) => l + PAGE);
    queueMicrotask(() => this.observeSentinel());
  }

  private observeSentinel(): void {
    const el = this.sentinel()?.nativeElement;
    if (el && this.observer) {
      this.observer.disconnect();
      this.observer.observe(el);
    } else {
      setTimeout(() => {
        const later = this.sentinel()?.nativeElement;
        if (later && this.observer) this.observer.observe(later);
      }, 200);
    }
  }

  protected stateOf(e: DexEntry): HoloState {
    const p = this.game.save().dex[e.id];
    return p?.o ? 'owned' : p ? 'seen' : 'unknown';
  }

  protected badgeOf(e: DexEntry): string {
    const p = this.game.save().dex[e.id];
    if (!p || p.o) return '';
    return p.f >= this.game.digitizeCost(e.id) ? 'READY' : p.f ? `${p.f}/${this.game.digitizeCost(e.id)}` : '';
  }

  protected label(e: DexEntry): string {
    return this.stateOf(e) === 'unknown' && !this.spoilers() ? `Unknown Digimon #${e.id}` : e.name;
  }

  protected toggleTier(t: number): void {
    this.tier.set(this.tier() === t ? null : t);
    this.limit.set(PAGE);
  }

  protected toggleAttr(a: AttributeName): void {
    this.attribute.set(this.attribute() === a ? null : a);
    this.limit.set(PAGE);
  }

  protected toggleField(id: number): void {
    this.field.set(this.field() === id ? null : id);
    this.limit.set(PAGE);
  }

  protected toggleSpoilers(): void {
    const next = !this.spoilers();
    this.spoilers.set(next);
    try {
      localStorage.setItem(SPOILER_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  protected reset(): void {
    this.query.set('');
    this.state.set('all');
    this.tier.set(null);
    this.attribute.set(null);
    this.field.set(null);
    this.xOnly.set(false);
    this.limit.set(PAGE);
  }
}

export function readSpoilers(): boolean {
  try {
    return localStorage.getItem(SPOILER_KEY) === '1';
  } catch {
    return false;
  }
}
