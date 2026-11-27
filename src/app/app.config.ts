import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';

import { routes } from './app.routes';
import { retryInterceptor } from './core/interceptors/retry.interceptor';
import { SettingsService } from './core/settings/settings.service';
import { PlayerService } from './core/player/player.service';
import { GameService } from './core/game/game.service';
import { DexIndexService } from './core/dex/dex-index.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withViewTransitions({
        skipInitialTransition: true,
        // Transitions abort harmlessly when the tab is hidden — swallow those rejections.
        onViewTransitionCreated: ({ transition }) => {
          transition.ready.catch(() => undefined);
          transition.finished.catch(() => undefined);
        },
      }),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([retryInterceptor])),
    provideAppInitializer(async () => {
      // Instantiate settings early so the chosen theme/motion apply before first paint.
      inject(SettingsService);
      const player = inject(PlayerService);
      const game = inject(GameService);
      const dex = inject(DexIndexService);
      const index = dex.load().catch(() => null);
      await player.init();
      await game.init();
      await index;
    }),
  ],
};
