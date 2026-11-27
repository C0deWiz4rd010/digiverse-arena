import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DexIndexService } from '../../core/dex/dex-index.service';
import { GameService } from '../../core/game/game.service';
import { GateService, PROTOCOLS } from '../../core/game/gate.service';
import { SoundService } from '../../core/feedback/sound.service';
import { ToastService } from '../../core/feedback/toast.service';
import { DigiSprite } from '../../design-system/components/digi-sprite';
import { combatPower } from '../../game/model/stats';

@Component({
  selector: 'app-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DigiSprite],
  templateUrl: './gate-page.html',
  styleUrl: './gate-page.scss',
})
export class GatePage {
  private readonly router = inject(Router);
  private readonly dex = inject(DexIndexService);
  private readonly game = inject(GameService);
  private readonly gate = inject(GateService);
  private readonly sound = inject(SoundService);
  private readonly toasts = inject(ToastService);

  protected readonly protocols = PROTOCOLS;
  protected readonly run = this.game.run;
  protected readonly daily = this.game.daily;
  protected readonly weeklyDone = this.gate.weeklyDone;
  protected readonly gateKeys = computed(() => this.game.items()['gate-key'] ?? 0);
  protected readonly squad = computed(() =>
    this.game.squad().map((m) => ({ owned: m, entry: this.dex.get(m.dexId), name: this.game.displayName(m) })),
  );
  protected readonly emptySlots = computed(() => Array.from({ length: Math.max(0, 3 - this.squad().length) }, (_, i) => i));
  protected readonly squadPower = computed(() =>
    this.squad().reduce((s, m) => s + (m.entry ? combatPower(m.entry, m.owned.level) : 0), 0),
  );
  protected readonly boss = computed(() => (this.dex.ready() ? this.gate.weeklyBoss() : null));
  protected readonly bossSeen = computed(() => {
    const b = this.boss();
    return b ? this.game.isSeen(b.id) : false;
  });
  protected readonly bossLevel = computed(() => Math.max(12, this.gate.squadProfile().level + 6));
  protected readonly activeRun = computed(() => this.run()?.status === 'active');
  protected readonly stats = this.game.stats;

  protected level(id: string): number {
    return this.game.protocolLevel(id);
  }

  protected pips(max: number): number[] {
    return Array.from({ length: max }, (_, i) => i);
  }

  protected startRun(mode: 'standard' | 'daily'): void {
    if (this.activeRun()) {
      void this.router.navigate(['/gate/run']);
      return;
    }
    if (this.gate.startRun(mode)) {
      this.sound.play('charge');
      void this.router.navigate(['/gate/run']);
    }
  }

  protected quick(): void {
    this.sound.play('select');
    this.gate.quickBattle();
  }

  protected weekly(): void {
    this.sound.play('select');
    this.gate.startWeeklyBoss();
  }

  protected buy(id: string): void {
    if (this.gate.buyProtocol(id)) {
      this.sound.play('levelup');
      this.toasts.success('Protocol upgraded', PROTOCOLS.find((p) => p.id === id)?.name);
    } else {
      this.sound.play('error');
    }
  }
}
