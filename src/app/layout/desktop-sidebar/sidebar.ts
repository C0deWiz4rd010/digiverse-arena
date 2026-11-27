import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { GameService } from '../../core/game/game.service';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { NAV_SECONDARY, NAV_TABS } from '../nav-items';

/** Desktop sidebar: same primary tabs as mobile plus secondary links and a dex progress meter. */
@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="side" aria-label="Sections">
      @for (tab of tabs; track tab.path) {
        <a
          class="side__item"
          [class.side__item--gate]="tab.center"
          [routerLink]="tab.path"
          routerLinkActive="side__item--active"
          [routerLinkActiveOptions]="{ exact: tab.path === '/' }"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="tab.iconPath" /></svg>
          <span>{{ tab.label }}</span>
          @if (tab.path === '/roster' && evoReady()) {
            <span class="side__badge">{{ evoReady() }}</span>
          }
        </a>
      }

      <p class="side__group">More</p>
      @for (link of secondary; track link.path) {
        <a class="side__item side__item--small" [routerLink]="link.path" routerLinkActive="side__item--active">
          <span class="side__emoji" aria-hidden="true">{{ link.icon }}</span>
          <span>{{ link.label }}</span>
        </a>
      }

      <div class="side__progress">
        <div class="side__progress-head">
          <span class="eyebrow">DigiDex</span>
          <strong>{{ owned() }} / {{ total() }}</strong>
        </div>
        <div class="meter" [style.--value]="pct() + '%'"></div>
        <span class="soft">{{ seen() }} seen · {{ pct() }}% owned</span>
      </div>
    </nav>
  `,
  styles: `
    .side {
      display: none;
    }
    @media (min-width: 1024px) {
      .side {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: var(--space-5) var(--space-2) var(--space-6);
      }
    }
    .side__item {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-height: 46px;
      padding: 0 var(--space-3);
      border-radius: var(--radius-md);
      color: var(--text-muted);
      font-family: var(--font-display);
      font-weight: 600;
      font-size: var(--text-base);
      transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
    }
    .side__item:hover {
      background: var(--color-surface-hover);
      color: var(--text-main);
    }
    .side__item svg {
      width: 22px;
      height: 22px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .side__item--active {
      color: var(--text-main);
      background: linear-gradient(90deg, color-mix(in srgb, var(--color-primary-500) 22%, transparent), transparent);
    }
    .side__item--active::before {
      content: '';
      position: absolute;
      left: 0;
      top: 10px;
      bottom: 10px;
      width: 3px;
      border-radius: 3px;
      background: var(--color-primary-500);
      box-shadow: 0 0 10px var(--color-primary-500);
    }
    .side__item--gate {
      margin: var(--space-2) 0;
      color: var(--text-main);
      border: 1px solid color-mix(in srgb, var(--color-primary-500) 45%, transparent);
      background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary-500) 14%, transparent), color-mix(in srgb, var(--color-secondary-500) 14%, transparent));
    }
    .side__item--gate.side__item--active,
    .side__item--gate:hover {
      color: #fff;
      background: linear-gradient(135deg, var(--color-primary-500), var(--color-secondary-500));
      box-shadow: 0 10px 24px -14px var(--color-primary-glow);
    }
    .side__item--gate.side__item--active::before {
      display: none;
    }
    .side__item--small {
      min-height: 38px;
      font-size: var(--text-sm);
    }
    .side__emoji {
      width: 22px;
      text-align: center;
    }
    .side__badge {
      margin-left: auto;
      min-width: 20px;
      padding: 0 6px;
      border-radius: var(--radius-pill);
      background: var(--color-danger-500);
      color: #fff;
      font-size: 0.7rem;
      line-height: 20px;
      text-align: center;
    }
    .side__group {
      margin: var(--space-5) 0 var(--space-1);
      padding: 0 var(--space-3);
      font-family: var(--font-pixel);
      font-size: 0.6rem;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--text-soft);
    }
    .side__progress {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin-top: var(--space-6);
      padding: var(--space-4);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-soft);
      background: var(--color-surface-glass);
      font-size: var(--text-2xs);
    }
    .side__progress-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: var(--text-sm);
    }
  `,
})
export class Sidebar {
  private readonly game = inject(GameService);
  private readonly dex = inject(DexIndexService);
  protected readonly tabs = NAV_TABS;
  protected readonly secondary = NAV_SECONDARY;
  protected readonly evoReady = this.game.digivolveReady;
  protected readonly owned = this.game.ownedCount;
  protected readonly seen = this.game.seenCount;
  protected readonly total = this.dex.total;
  protected readonly pct = computed(() =>
    this.total() ? Math.round((this.owned() / this.total()) * 1000) / 10 : 0,
  );
}
