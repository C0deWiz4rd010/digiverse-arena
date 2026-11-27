import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { TIER_LABELS, evolutionGraph, rarityOf, searchDex, type DexEntry } from '../../core/dex/dex-index';
import { DigimonRepository } from '../../core/repositories/digimon-repository';
import { primaryDescription, type Digimon } from '../../core/models/digimon';
import { GameService } from '../../core/game/game.service';
import { ProgressService } from '../../core/game/progress.service';
import { CinematicService } from '../../core/feedback/cinematic.service';
import { SoundService } from '../../core/feedback/sound.service';
import { digiDb } from '../../core/cache/digi-db';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { DigiStatRadar } from '../../design-system/components/digi-stat-radar';
import { DigiEvoTree } from '../../design-system/components/digi-evo-tree';
import { ELEMENT_ICONS, STATUS_INFO, combatPower, combatStats, skillsFor, type CombatStats } from '../../game/model/stats';
import { readSpoilers } from './dex-page';

@Component({
  selector: 'app-dex-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite, DigiStatRadar, DigiEvoTree],
  templateUrl: './dex-detail-page.html',
  styleUrl: './dex-detail-page.scss',
})
export class DexDetailPage {
  private readonly dex = inject(DexIndexService);
  private readonly repo = inject(DigimonRepository);
  private readonly game = inject(GameService);
  private readonly progress = inject(ProgressService);
  private readonly cinematic = inject(CinematicService);
  private readonly sound = inject(SoundService);
  private readonly router = inject(Router);

  /** Route param. */
  readonly id = input.required<string>();

  protected readonly ready = this.dex.ready;
  protected readonly spoilers = signal(readSpoilers());
  protected readonly detail = signal<Digimon | null>(null);
  protected readonly detailError = signal(false);
  protected readonly favorite = signal(false);
  protected readonly compareQuery = signal('');
  protected readonly compareWith = signal<DexEntry | null>(null);
  protected readonly elementIcons = ELEMENT_ICONS;
  protected readonly statusInfo = STATUS_INFO;

  protected readonly entry = computed(() => this.dex.index()?.byId.get(Number(this.id())) ?? null);
  protected readonly progressEntry = computed(() => {
    const e = this.entry();
    return e ? this.game.save().dex[e.id] : undefined;
  });
  protected readonly owned = computed(() => !!this.progressEntry()?.o);
  protected readonly revealed = computed(() => !!this.progressEntry() || this.spoilers());
  protected readonly rarity = computed(() => (this.entry() ? rarityOf(this.entry() as DexEntry) : 'common'));
  protected readonly stage = computed(() => {
    const e = this.entry();
    return e?.level ? `${e.level} · ${TIER_LABELS[e.tier]}` : 'Unknown stage';
  });
  protected readonly fragments = computed(() => this.progressEntry()?.f ?? 0);
  protected readonly cost = computed(() => (this.entry() ? this.game.digitizeCost((this.entry() as DexEntry).id) : 10));
  protected readonly fragPct = computed(() => Math.min(100, Math.round((this.fragments() / this.cost()) * 100)));
  protected readonly level = computed(() => {
    const e = this.entry();
    const own = e ? this.game.roster().find((r) => r.dexId === e.id) : undefined;
    return own?.level ?? 20;
  });
  protected readonly stats = computed<CombatStats | null>(() => (this.entry() ? combatStats(this.entry() as DexEntry, this.level()) : null));
  protected readonly compareStats = computed(() => {
    const c = this.compareWith();
    return c ? combatStats(c, this.level()) : null;
  });
  protected readonly power = computed(() => (this.entry() ? combatPower(this.entry() as DexEntry, this.level()) : 0));
  protected readonly skills = computed(() => (this.entry() ? skillsFor(this.entry() as DexEntry) : []));
  protected readonly graph = computed(() => {
    const index = this.dex.index();
    const e = this.entry();
    return index && e ? evolutionGraph(index, e.id, 2, 2, 30) : { nodes: [], edges: [] };
  });
  protected readonly fields = computed(() => {
    const index = this.dex.index();
    const e = this.entry();
    if (!index || !e) return [];
    return e.fields.map((id) => index.fieldById.get(id)).filter((f) => !!f);
  });
  protected readonly description = computed(() => {
    const d = this.detail();
    return d ? primaryDescription(d) : null;
  });
  protected readonly skillTexts = computed(() => this.detail()?.skills ?? []);
  protected readonly compareResults = computed(() => {
    const index = this.dex.index();
    const q = this.compareQuery();
    if (!index || q.length < 2) return [];
    return searchDex(index, q, 6).filter((e) => this.game.isSeen(e.id) || this.spoilers());
  });
  protected readonly neighbours = computed(() => {
    const index = this.dex.index();
    const e = this.entry();
    if (!index || !e) return { prev: null, next: null };
    const i = index.entries.indexOf(e);
    return { prev: index.entries[i - 1] ?? null, next: index.entries[i + 1] ?? null };
  });

  protected readonly isKnown = (id: number): boolean => this.game.isSeen(id);

  constructor() {
    effect((onCleanup) => {
      const e = this.entry();
      const revealed = this.revealed();
      this.detail.set(null);
      this.detailError.set(false);
      this.compareWith.set(null);
      if (!e) return;
      let alive = true;
      void digiDb.favorites
        .get(e.id)
        .then((f) => alive && this.favorite.set(!!f))
        .catch(() => undefined);
      if (revealed) {
        this.repo
          .getDigimon(e.id)
          .then((d) => alive && this.detail.set(d))
          .catch(() => alive && this.detailError.set(true));
      }
      onCleanup(() => (alive = false));
    });
  }

  protected async digitize(): Promise<void> {
    const e = this.entry();
    if (!e) return;
    const owned = this.game.digitize(e.id);
    if (!owned) return;
    await this.cinematic.play({ kind: 'digitize', to: e });
    await this.progress.syncAchievements();
  }

  protected async toggleFavorite(): Promise<void> {
    const e = this.entry();
    if (!e) return;
    if (this.favorite()) {
      await digiDb.favorites.delete(e.id).catch(() => undefined);
      this.favorite.set(false);
    } else {
      await digiDb.favorites.put({ id: e.id, name: e.name, image: e.image, createdAt: Date.now() }).catch(() => undefined);
      this.favorite.set(true);
      this.sound.play('select');
    }
  }

  protected pickCompare(e: DexEntry): void {
    this.compareWith.set(e);
    this.compareQuery.set('');
  }

  protected goto(e: DexEntry): void {
    void this.router.navigate(['/dex', e.id]);
  }
}
