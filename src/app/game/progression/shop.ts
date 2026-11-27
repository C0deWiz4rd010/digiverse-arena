import { THEME_OPTIONS, type ThemeId } from '../../core/settings/settings.model';
import type { ItemId } from '../model/save';

export interface ShopThemeItem {
  kind: 'theme';
  id: ThemeId;
  label: string;
  hint: string;
  swatch: [string, string];
  price: number;
}

export interface ShopTitleItem {
  kind: 'title';
  id: string;
  label: string;
  hint: string;
  price: number;
}

export interface ShopGameItem {
  kind: 'item';
  id: ItemId;
  price: number;
  /** Optional daily stock limit (null = unlimited). */
  tag?: string;
}

export type ShopItem = ShopThemeItem | ShopTitleItem | ShopGameItem;

/** Consumables & digivolution items. */
export const SHOP_ITEMS: readonly ShopGameItem[] = [
  { kind: 'item', id: 'digi-egg', price: 320, tag: 'Hatch a new Fresh partner' },
  { kind: 'item', id: 'meat', price: 35 },
  { kind: 'item', id: 'recovery-disk', price: 90 },
  { kind: 'item', id: 'x-program', price: 650, tag: 'Rare' },
  { kind: 'item', id: 'digimental', price: 520, tag: 'Rare' },
  { kind: 'item', id: 'dna-charge', price: 520, tag: 'Rare' },
  { kind: 'item', id: 'gate-key', price: 450 },
];

/** Purchasable neon themes (all premium theme options). */
export const SHOP_THEMES: readonly ShopThemeItem[] = THEME_OPTIONS.filter((t) => t.premium).map((t) => ({
  kind: 'theme',
  id: t.id,
  label: t.label,
  hint: t.hint,
  swatch: t.swatch,
  price: 250,
}));

/** Purchasable cosmetic titles shown on the profile. */
export const SHOP_TITLES: readonly ShopTitleItem[] = [
  { kind: 'title', id: 'Digi-Ace', label: 'Digi-Ace', hint: 'For the confident', price: 150 },
  { kind: 'title', id: 'Data Ghost', label: 'Data Ghost', hint: 'Silent and precise', price: 150 },
  { kind: 'title', id: 'Crest Bearer', label: 'Crest Bearer', hint: 'Courage, friendship, and bits', price: 220 },
  { kind: 'title', id: 'Gate Runner', label: 'Gate Runner', hint: 'Never stops exploring', price: 220 },
  { kind: 'title', id: 'Grand Tamer', label: 'Grand Tamer', hint: 'A prestige title', price: 500 },
];
