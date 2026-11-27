import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DexEntry, EvoGraph } from '../../core/dex/dex-index';
import { DigiSprite } from './digi-sprite';

interface LaidNode {
  entry: DexEntry;
  depth: number;
  x: number;
  y: number;
}

const COL_W = 150;
const ROW_H = 112;
const MAX_PER_COL = 8;

/**
 * Horizontal evolution graph: columns are evolution depth (ancestors left, descendants right),
 * curved neon links between nodes. Nodes are buttons; unknown Digimon render as silhouettes.
 */
@Component({
  selector: 'digi-evo-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DigiSprite],
  template: `
    <div class="evo" role="group" aria-label="Evolution tree">
      <div class="evo__canvas" [style.width.px]="layout().width" [style.height.px]="layout().height">
        <svg class="evo__links" [attr.width]="layout().width" [attr.height]="layout().height" aria-hidden="true">
          <defs>
            <linearGradient id="evo-grad" x1="0" x2="1">
              <stop offset="0%" stop-color="var(--color-primary-500)" stop-opacity="0.2" />
              <stop offset="100%" stop-color="var(--color-secondary-500)" stop-opacity="0.9" />
            </linearGradient>
          </defs>
          @for (l of links(); track l.key) {
            <path [attr.d]="l.d" [class.hot]="l.hot" />
          }
        </svg>
        @for (n of layout().nodes; track n.entry.id) {
          <button
            type="button"
            class="node"
            [class.node--root]="n.entry.id === rootId()"
            [class.node--known]="isKnown()(n.entry.id)"
            [style.left.px]="n.x"
            [style.top.px]="n.y"
            [attr.aria-label]="isKnown()(n.entry.id) || spoilers() ? n.entry.name : 'Unknown Digimon'"
            (click)="selected.emit(n.entry)"
          >
            <digi-sprite
              [dexId]="n.entry.id"
              [image]="n.entry.image"
              [alt]="n.entry.name"
              [mode]="isKnown()(n.entry.id) || spoilers() ? 'full' : 'silhouette'"
              [size]="62"
            />
            <span class="node__name">{{ isKnown()(n.entry.id) || spoilers() ? n.entry.name : '???' }}</span>
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .evo {
      overflow-x: auto;
      overflow-y: hidden;
      padding: var(--space-2) 0 var(--space-3);
      scrollbar-width: thin;
      mask: linear-gradient(90deg, transparent, #000 18px, #000 calc(100% - 18px), transparent);
    }
    .evo__canvas {
      position: relative;
      margin: 0 auto;
    }
    .evo__links {
      position: absolute;
      inset: 0;
    }
    path {
      fill: none;
      stroke: url(#evo-grad);
      stroke-width: 1.5;
      opacity: 0.55;
    }
    path.hot {
      stroke-width: 2.5;
      opacity: 1;
      filter: drop-shadow(0 0 4px var(--color-primary-500));
    }
    .node {
      position: absolute;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      width: 120px;
      padding: 6px 4px;
      transform: translate(-50%, -50%);
      border: 1px solid var(--border-soft);
      border-radius: var(--radius-md);
      background: var(--color-surface-900);
      cursor: pointer;
      transition: transform var(--dur-fast) var(--ease-out), border-color var(--dur-fast) ease;
    }
    .node:hover {
      transform: translate(-50%, -50%) scale(1.06);
      border-color: var(--color-primary-500);
    }
    .node--root {
      border-color: var(--color-primary-500);
      box-shadow: 0 0 24px -6px var(--color-primary-glow);
      background: color-mix(in srgb, var(--color-primary-500) 12%, var(--color-surface-900));
    }
    .node__name {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--text-2xs);
      font-weight: 600;
    }
  `,
})
export class DigiEvoTree {
  readonly graph = input.required<EvoGraph>();
  readonly rootId = input.required<number>();
  /** Returns whether a Digimon has been discovered (others render as silhouettes). */
  readonly isKnown = input<(id: number) => boolean>(() => true);
  readonly spoilers = input(false);
  readonly selected = output<DexEntry>();

  protected readonly layout = computed(() => {
    const g = this.graph();
    const byDepth = new Map<number, DexEntry[]>();
    for (const n of g.nodes) {
      const list = byDepth.get(n.depth) ?? [];
      if (list.length < MAX_PER_COL) list.push(n.entry);
      byDepth.set(n.depth, list);
    }
    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    const tallest = Math.max(1, ...[...byDepth.values()].map((l) => l.length));
    const height = tallest * ROW_H;
    const nodes: LaidNode[] = [];
    depths.forEach((depth, col) => {
      const list = byDepth.get(depth) as DexEntry[];
      const offset = (height - list.length * ROW_H) / 2;
      list.forEach((entry, row) =>
        nodes.push({ entry, depth, x: col * COL_W + COL_W / 2, y: offset + row * ROW_H + ROW_H / 2 }),
      );
    });
    return { nodes, width: Math.max(COL_W, depths.length * COL_W), height };
  });

  protected readonly links = computed(() => {
    const pos = new Map(this.layout().nodes.map((n) => [n.entry.id, n]));
    const root = this.rootId();
    return this.graph()
      .edges.map((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;
        const x1 = a.x + 60;
        const x2 = b.x - 60;
        const mid = (x1 + x2) / 2;
        return {
          key: `${e.from}-${e.to}`,
          d: `M${x1},${a.y} C${mid},${a.y} ${mid},${b.y} ${x2},${b.y}`,
          hot: e.from === root || e.to === root,
        };
      })
      .filter((l): l is { key: string; d: string; hot: boolean } => !!l);
  });
}
