import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GameService } from '../../core/game/game.service';
import { MINIGAMES, DIGIDLE_TRIES } from '../../game/minigames/minigames';

/** The arcade hall: every minigame as a glowing cabinet. */
@Component({
  selector: 'app-arcade',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="page">
      <header class="page-head">
        <p class="eyebrow">Arcade</p>
        <h2>Test your DigiDex mastery</h2>
        <p>Every game uses real data from all 1,488 Digimon. Winning earns bits and data fragments of the Digimon you meet.</p>
      </header>

      <div class="hall">
        @for (g of games; track g.id) {
          <a class="cab" [routerLink]="['/play', g.id]" [style.--cab]="g.color" [class.cab--daily]="g.daily">
            <span class="cab__screen" aria-hidden="true">
              <span class="cab__icon">{{ g.icon }}</span>
            </span>
            <span class="cab__body">
              @if (g.daily) {
                <span class="chip chip--gold">{{ digidleLabel() }}</span>
              }
              <strong>{{ g.title }}</strong>
              <span>{{ g.tagline }}</span>
              <small>Best {{ record(g.id).best }} · {{ record(g.id).plays }} plays</small>
            </span>
          </a>
        }
      </div>
    </section>
  `,
  styles: `
    .hall {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: var(--space-4);
    }
    .cab {
      --cab: var(--color-primary-500);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border-radius: var(--radius-xl);
      border: 2px solid color-mix(in srgb, var(--cab) 40%, transparent);
      background: linear-gradient(180deg, #121a33, #080c18);
      color: var(--text-main);
      box-shadow: var(--shadow-card);
      transition: transform var(--dur-med) var(--ease-spring), box-shadow var(--dur-med) ease;
    }
    .cab:hover {
      transform: translateY(-5px);
      box-shadow: var(--shadow-pop), 0 0 40px -14px var(--cab);
    }
    .cab--daily {
      grid-column: 1 / -1;
    }
    @media (min-width: 768px) {
      .cab--daily {
        flex-direction: row;
      }
      .cab--daily .cab__screen {
        width: 40%;
      }
    }
    .cab__screen {
      position: relative;
      display: grid;
      place-items: center;
      min-height: 140px;
      background:
        radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--cab) 40%, transparent), transparent 65%),
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.04) 0 1px, transparent 1px 3px),
        #050812;
      border-bottom: 2px solid color-mix(in srgb, var(--cab) 30%, transparent);
    }
    .cab__icon {
      font-size: 3.6rem;
      filter: drop-shadow(0 0 24px var(--cab));
      transition: transform var(--dur-med) var(--ease-spring);
    }
    .cab:hover .cab__icon {
      transform: scale(1.15) rotate(-6deg);
    }
    .cab__body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: var(--space-4);
    }
    .cab__body strong {
      font-family: var(--font-display);
      font-size: var(--text-lg);
    }
    .cab__body span:not(.chip) {
      color: var(--text-muted);
      font-size: var(--text-sm);
    }
    .cab__body small {
      margin-top: var(--space-2);
      font-family: var(--font-pixel);
      font-size: 0.55rem;
      letter-spacing: 0.06em;
      color: var(--text-soft);
    }
  `,
})
export class ArcadePage {
  private readonly game = inject(GameService);
  protected readonly games = MINIGAMES;

  protected record(id: string) {
    return this.game.minigame(id);
  }

  protected digidleLabel(): string {
    const d = this.game.daily();
    if (d.digidleSolved) return '✓ Solved today';
    if (d.digidleGuesses.length >= DIGIDLE_TRIES) return 'Done for today';
    return 'Daily puzzle';
  }
}
