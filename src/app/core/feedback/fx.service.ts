import { Injectable, inject } from '@angular/core';
import { SettingsService } from '../settings/settings.service';

export type BurstKind = 'confetti' | 'sparks' | 'data' | 'hearts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  spin: number;
  angle: number;
  shape: 'rect' | 'circle' | 'heart';
  gravity: number;
}

const PALETTES: Record<BurstKind, string[]> = {
  confetti: ['#00e5ff', '#8b5cf6', '#ffc23d', '#ff5fd2', '#3dffa8', '#ffffff'],
  sparks: ['#fff6c2', '#ffc23d', '#ff9f1c', '#ffffff'],
  data: ['#00e5ff', '#5ff4ff', '#3dffa8', '#c8fdff'],
  hearts: ['#ff5f8f', '#ff8fb1', '#ffd1e0'],
};

/**
 * Lightweight celebration effects: canvas particle bursts and "fly to wallet" reward tokens.
 * Automatically disabled when motion is off or the lite FX mode is active.
 */
@Injectable({ providedIn: 'root' })
export class FxService {
  private readonly settings = inject(SettingsService);
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private raf = 0;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  resize(): void {
    if (!this.canvas) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = innerWidth * dpr;
    this.canvas.height = innerHeight * dpr;
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private get enabled(): boolean {
    return this.settings.motion() !== 'off' && !this.settings.reduceEffects();
  }

  /** Burst at viewport coordinates (or at the center of an element). */
  burst(at: { x: number; y: number } | Element, kind: BurstKind = 'confetti', count = 60): void {
    if (!this.enabled || !this.ctx) return;
    const { x, y } = at instanceof Element ? center(at) : at;
    const palette = PALETTES[kind];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === 'sparks' ? 3 + Math.random() * 7 : 2 + Math.random() * 6;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (kind === 'confetti' ? 4 : kind === 'hearts' ? 2 : 0),
        life: 0,
        max: 50 + Math.random() * 40,
        size: kind === 'sparks' ? 2 + Math.random() * 2 : kind === 'hearts' ? 8 + Math.random() * 6 : 4 + Math.random() * 5,
        color: palette[Math.floor(Math.random() * palette.length)],
        spin: (Math.random() - 0.5) * 0.3,
        angle: Math.random() * Math.PI,
        shape: kind === 'hearts' ? 'heart' : kind === 'sparks' ? 'circle' : 'rect',
        gravity: kind === 'data' ? -0.02 : kind === 'hearts' ? -0.04 : 0.16,
      });
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  /** Big celebratory rain from the top of the screen. */
  celebrate(): void {
    if (!this.enabled) return;
    const w = innerWidth;
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.burst({ x: w * (0.15 + Math.random() * 0.7), y: innerHeight * 0.3 }, 'confetti', 50), i * 140);
    }
  }

  /** Animates `count` tokens from `from` to the element matching `targetSelector` (e.g. the wallet). */
  flyTo(from: Element | { x: number; y: number }, targetSelector: string, icon: string, count = 6): void {
    const target = document.querySelector(targetSelector);
    if (!this.enabled || !target) return;
    const start = from instanceof Element ? center(from) : from;
    const end = center(target);
    for (let i = 0; i < count; i++) {
      const token = document.createElement('span');
      token.textContent = icon;
      token.setAttribute('aria-hidden', 'true');
      Object.assign(token.style, {
        position: 'fixed',
        left: `${start.x}px`,
        top: `${start.y}px`,
        zIndex: '450',
        pointerEvents: 'none',
        fontSize: '20px',
        filter: 'drop-shadow(0 0 8px rgba(255,200,60,.8))',
      } satisfies Partial<CSSStyleDeclaration>);
      document.body.appendChild(token);
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const spread = (Math.random() - 0.5) * 120;
      const anim = token.animate(
        [
          { transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0 },
          { transform: `translate(calc(-50% + ${spread}px), calc(-50% - 60px)) scale(1.2)`, opacity: 1, offset: 0.3 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0.9 },
        ],
        { duration: 750 + i * 70, easing: 'cubic-bezier(.5,0,.75,0)', delay: i * 45, fill: 'forwards' },
      );
      anim.onfinish = () => {
        token.remove();
        if (i === count - 1) {
          target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], {
            duration: 320,
            easing: 'ease-out',
          });
        }
      };
    }
  }

  private readonly tick = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.canvas) {
      this.raf = 0;
      return;
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const p of this.particles) {
      p.life++;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.spin;
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      if (p.shape === 'circle') {
        ctx.shadowBlur = 8;
        ctx.shadowColor = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'heart') {
        ctx.font = `${p.size * 2}px sans-serif`;
        ctx.fillText('♥', -p.size / 2, p.size / 2);
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.raf = this.particles.length ? requestAnimationFrame(this.tick) : 0;
    if (!this.raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
