import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PlayerService } from '../../core/player/player.service';
import { GameService } from '../../core/game/game.service';
import { SettingsService } from '../../core/settings/settings.service';
import { SoundService } from '../../core/feedback/sound.service';
import { ToastService } from '../../core/feedback/toast.service';
import { FxService } from '../../core/feedback/fx.service';
import { ITEMS } from '../../game/model/save';
import { SHOP_ITEMS, SHOP_THEMES, SHOP_TITLES, type ShopGameItem, type ShopThemeItem, type ShopTitleItem } from '../../game/progression/shop';

type Tab = 'items' | 'themes' | 'titles';

/** Nexus Exchange: spend bits on items, digivolution gear, themes and titles. */
@Component({
  selector: 'app-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="shop-head">
        <div class="page-head">
          <p class="eyebrow">Nexus Exchange</p>
          <h2>Spend your bits</h2>
          <p>Digi-Eggs, digivolution items, Gate Keys and cosmetics.</p>
        </div>
        <div class="balance">
          <span aria-hidden="true">💠</span>
          <strong>{{ bits().toLocaleString('en-US') }}</strong>
          <small>bits</small>
        </div>
      </header>

      <div class="tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button role="tab" type="button" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
        }
      </div>

      @switch (tab()) {
        @case ('items') {
          <div class="grid-auto" style="--min: 220px">
            @for (i of items; track i.id) {
              <article class="item" [class.item--rare]="i.tag === 'Rare'">
                <span class="item__icon">{{ info(i).icon }}</span>
                <strong>{{ info(i).name }}</strong>
                <small>{{ info(i).description }}</small>
                @if (i.tag) {
                  <span class="chip chip--gold">{{ i.tag }}</span>
                }
                <span class="item__own">Owned: {{ owned(i) }}</span>
                <button class="btn btn--gold btn--block" type="button" [disabled]="bits() < i.price" (click)="buyItem(i, $event)">
                  💠 {{ i.price }}
                </button>
              </article>
            }
          </div>
        }
        @case ('themes') {
          <div class="grid-auto" style="--min: 200px">
            @for (t of themes; track t.id) {
              <article class="item">
                <span class="swatch" [style.background]="'linear-gradient(135deg,' + t.swatch[0] + ',' + t.swatch[1] + ')'"></span>
                <strong>{{ t.label }}</strong>
                <small>{{ t.hint }}</small>
                @if (hasTheme(t)) {
                  <button class="btn btn--block" type="button" [disabled]="settings.theme() === t.id" (click)="apply(t)">
                    {{ settings.theme() === t.id ? 'Active' : 'Apply' }}
                  </button>
                } @else {
                  <button class="btn btn--gold btn--block" type="button" [disabled]="bits() < t.price" (click)="buyTheme(t, $event)">💠 {{ t.price }}</button>
                }
              </article>
            }
          </div>
        }
        @case ('titles') {
          <div class="grid-auto" style="--min: 200px">
            @for (t of titles; track t.id) {
              <article class="item">
                <span class="item__icon">🏷️</span>
                <strong>{{ t.label }}</strong>
                <small>{{ t.hint }}</small>
                @if (hasTitle(t)) {
                  <button class="btn btn--block" type="button" [disabled]="profile().title === t.id" (click)="equip(t)">
                    {{ profile().title === t.id ? 'Equipped' : 'Equip' }}
                  </button>
                } @else {
                  <button class="btn btn--gold btn--block" type="button" [disabled]="bits() < t.price" (click)="buyTitle(t, $event)">💠 {{ t.price }}</button>
                }
              </article>
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    .shop-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--space-4);
    }
    .balance {
      display: flex;
      align-items: baseline;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-5);
      border-radius: var(--radius-lg);
      border: 1px solid rgba(255, 194, 61, 0.4);
      background: rgba(255, 194, 61, 0.08);
      color: var(--color-accent-500);
    }
    .balance strong {
      font-family: var(--font-display);
      font-size: var(--text-2xl);
    }
    .tabs {
      display: flex;
      gap: var(--space-2);
      border-bottom: 1px solid var(--border-soft);
    }
    .tabs button {
      padding: var(--space-3) var(--space-3);
      border: 0;
      border-bottom: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      font-family: var(--font-display);
      font-weight: 700;
      cursor: pointer;
    }
    .tabs [aria-selected='true'] {
      color: var(--text-main);
      border-bottom-color: var(--color-accent-500);
    }
    .item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-2);
      padding: var(--space-4);
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-soft);
      background: linear-gradient(170deg, rgba(255, 255, 255, 0.05), transparent 50%), var(--color-surface-800);
    }
    .item--rare {
      border-color: rgba(181, 123, 255, 0.45);
      box-shadow: 0 0 30px -16px var(--color-variable);
    }
    .item strong {
      font-family: var(--font-display);
      font-size: var(--text-lg);
    }
    .item small {
      color: var(--text-muted);
      flex: 1;
    }
    .item__icon {
      font-size: 2.2rem;
    }
    .item__own {
      font-size: var(--text-2xs);
      color: var(--text-soft);
    }
    .swatch {
      width: 100%;
      height: 70px;
      border-radius: var(--radius-md);
    }
  `,
})
export class ShopPage {
  private readonly player = inject(PlayerService);
  private readonly game = inject(GameService);
  protected readonly settings = inject(SettingsService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);
  private readonly fx = inject(FxService);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'items', label: 'Items' },
    { id: 'themes', label: 'Themes' },
    { id: 'titles', label: 'Titles' },
  ];
  protected readonly tab = signal<Tab>('items');
  protected readonly items = SHOP_ITEMS;
  protected readonly themes = SHOP_THEMES;
  protected readonly titles = SHOP_TITLES;
  protected readonly bits = this.player.bits;
  protected readonly profile = this.player.profile;
  private readonly inventory = computed(() => this.game.items());

  protected info(i: ShopGameItem) {
    return ITEMS[i.id];
  }

  protected owned(i: ShopGameItem): number {
    return this.inventory()[i.id] ?? 0;
  }

  protected hasTheme(t: ShopThemeItem): boolean {
    return this.player.isThemeUnlocked(t.id);
  }

  protected hasTitle(t: ShopTitleItem): boolean {
    return this.profile().unlockedTitles.includes(t.id);
  }

  protected async buyItem(i: ShopGameItem, event: Event): Promise<void> {
    if (!(await this.player.spendBits(i.price))) return this.fail();
    this.game.addItem(i.id, 1);
    this.success(`${ITEMS[i.id].name} purchased`, event);
  }

  protected async buyTheme(t: ShopThemeItem, event: Event): Promise<void> {
    if (!(await this.player.spendBits(t.price))) return this.fail();
    await this.player.unlockTheme(t.id);
    this.settings.setTheme(t.id);
    this.success(`${t.label} unlocked`, event);
  }

  protected async buyTitle(t: ShopTitleItem, event: Event): Promise<void> {
    if (!(await this.player.spendBits(t.price))) return this.fail();
    await this.player.equipTitle(t.id);
    this.success(`Title “${t.label}” unlocked`, event);
  }

  protected apply(t: ShopThemeItem): void {
    this.settings.setTheme(t.id);
    this.sound.play('select');
  }

  protected async equip(t: ShopTitleItem): Promise<void> {
    await this.player.equipTitle(t.id);
    this.sound.play('select');
  }

  private success(title: string, event: Event): void {
    this.sound.play('coin');
    this.fx.burst(event.target as Element, 'sparks', 30);
    this.toasts.success(title);
  }

  private fail(): void {
    this.sound.play('error');
  }
}
