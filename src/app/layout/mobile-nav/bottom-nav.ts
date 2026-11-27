import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { GameService } from '../../core/game/game.service';
import { HapticsService } from '../../core/feedback/haptics.service';
import { NAV_TABS } from '../nav-items';

/** Mobile bottom navigation: 4 tabs + a raised center "Gate" button. Hidden on desktop. */
@Component({
  selector: 'app-bottom-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="nav" aria-label="Main">
      @for (tab of tabs; track tab.path) {
        <a
          class="nav__item"
          [class.nav__item--center]="tab.center"
          [routerLink]="tab.path"
          routerLinkActive="nav__item--active"
          [routerLinkActiveOptions]="{ exact: tab.path === '/' }"
          (click)="haptics.tap()"
        >
          <span class="nav__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path [attr.d]="tab.iconPath" /></svg>
            @if (badge(tab.path); as b) {
              <span class="nav__badge">{{ b }}</span>
            }
          </span>
          <span class="nav__label">{{ tab.label }}</span>
        </a>
      }
    </nav>
  `,
  styles: `
    .nav {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: var(--z-nav);
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      align-items: end;
      height: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
      padding: 0 max(var(--space-2), env(safe-area-inset-right)) env(safe-area-inset-bottom)
        max(var(--space-2), env(safe-area-inset-left));
      background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-900) 70%, transparent), var(--color-bg-950));
      backdrop-filter: blur(18px) saturate(1.4);
      -webkit-backdrop-filter: blur(18px) saturate(1.4);
      border-top: 1px solid var(--border-soft);
    }
    @media (min-width: 1024px) {
      .nav {
        display: none;
      }
    }
    .nav__item {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      height: var(--bottom-nav-height);
      color: var(--text-soft);
      font-size: 0.66rem;
      font-weight: 600;
      letter-spacing: 0.03em;
      transition: color var(--dur-fast) ease;
    }
    .nav__item:active .nav__icon {
      transform: scale(0.88);
    }
    .nav__icon {
      position: relative;
      display: grid;
      place-items: center;
      width: 42px;
      height: 30px;
      border-radius: var(--radius-pill);
      transition: background var(--dur-med) var(--ease-out), transform var(--dur-fast) var(--ease-out);
    }
    svg {
      width: 22px;
      height: 22px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .nav__item--active {
      color: var(--text-main);
    }
    .nav__item--active .nav__icon {
      background: color-mix(in srgb, var(--color-primary-500) 18%, transparent);
      color: var(--color-primary-400);
      box-shadow: 0 0 18px -6px var(--color-primary-glow);
    }
    .nav__item--center .nav__icon {
      width: 58px;
      height: 58px;
      margin-top: -26px;
      border-radius: 18px;
      color: #fff;
      background: linear-gradient(135deg, var(--color-primary-500), var(--color-secondary-500));
      box-shadow:
        0 10px 26px -8px var(--color-primary-glow),
        0 0 0 4px var(--color-bg-950),
        inset 0 1px 0 rgba(255, 255, 255, 0.4);
      transform: rotate(45deg);
    }
    .nav__item--center svg {
      transform: rotate(-45deg);
      width: 26px;
      height: 26px;
      stroke-width: 2.2;
    }
    .nav__item--center.nav__item--active .nav__icon {
      color: #fff;
      background: linear-gradient(135deg, var(--color-primary-400), var(--color-secondary-500));
    }
    .nav__item--center .nav__badge {
      transform: rotate(-45deg);
    }
    .nav__badge {
      position: absolute;
      top: -4px;
      right: -2px;
      min-width: 17px;
      height: 17px;
      padding: 0 4px;
      border-radius: var(--radius-pill);
      background: var(--color-danger-500);
      color: #fff;
      font-size: 0.6rem;
      font-weight: 800;
      line-height: 17px;
      text-align: center;
      box-shadow: 0 0 0 2px var(--color-bg-950);
      animation: pop-in 300ms var(--ease-spring);
    }
  `,
})
export class BottomNav {
  private readonly game = inject(GameService);
  protected readonly haptics = inject(HapticsService);
  protected readonly tabs = NAV_TABS;

  private readonly badges = computed<Record<string, string>>(() => {
    const care = this.game.care();
    const daily = this.game.daily();
    const homeTodo = (care.scanned ? 0 : 1) + (daily.digidleSolved || daily.digidleGuesses.length >= 6 ? 0 : 1);
    const evo = this.game.digivolveReady();
    return {
      '/': homeTodo ? String(homeTodo) : '',
      '/roster': evo ? String(evo) : '',
      '/gate': this.game.run()?.status === 'active' ? '!' : '',
    };
  });

  protected badge(path: string): string {
    return this.badges()[path] ?? '';
  }
}
