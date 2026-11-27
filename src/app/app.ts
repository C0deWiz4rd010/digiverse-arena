import { Component, computed, effect, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { BottomNav } from './layout/mobile-nav/bottom-nav';
import { Sidebar } from './layout/desktop-sidebar/sidebar';
import { PlayerService } from './core/player/player.service';
import { GameService } from './core/game/game.service';
import { ToastHost } from './design-system/components/toast-host';
import { ScrollTopFab } from './design-system/components/scroll-top-fab';
import { CinematicHost } from './design-system/components/cinematic-host';
import { FxHost } from './design-system/components/fx-host';
import { DigiSprite } from './design-system/components/digi-sprite';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, BottomNav, Sidebar, ToastHost, ScrollTopFab, CinematicHost, FxHost, DigiSprite],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly player = inject(PlayerService);
  private readonly game = inject(GameService);
  private readonly router = inject(Router);

  protected readonly brand = 'DigiVerse Arena';
  protected readonly rank = this.player.rank;
  protected readonly bits = this.player.bits;
  protected readonly partner = this.game.partnerEntry;
  protected readonly started = this.game.hasStarted;
  protected readonly bitsLabel = computed(() => {
    const value = this.bits();
    return value >= 10000 ? `${(value / 1000).toFixed(1)}k` : value.toLocaleString('en-US');
  });
  /** Circumference fraction for the rank ring. */
  protected readonly ringDash = computed(() => `${Math.round(this.rank().progress * 100)} 100`);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** Immersive routes hide the chrome (onboarding, battles). */
  protected readonly immersive = computed(() => /^\/(welcome|battle)/.test(this.url()));

  constructor() {
    effect(() => {
      const url = this.url();
      if (this.game.loaded() && !this.game.hasStarted() && !url.startsWith('/welcome')) {
        void this.router.navigate(['/welcome']);
      }
    });
  }
}
