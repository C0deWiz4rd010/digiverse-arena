import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { FxService } from '../../core/feedback/fx.service';

/** Full-screen, click-through canvas used by {@link FxService} for particle bursts. */
@Component({
  selector: 'digi-fx-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 420;
      pointer-events: none;
    }
  `,
  host: { '(window:resize)': 'onResize()' },
})
export class FxHost {
  private readonly fx = inject(FxService);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    afterNextRender(() => this.fx.attach(this.canvas().nativeElement));
  }

  protected onResize(): void {
    this.fx.resize();
  }
}
