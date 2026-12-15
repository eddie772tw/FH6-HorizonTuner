import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const html = readFileSync(resolve(process.cwd(), '../hud_overlay/mclaren_720s/index.html'), 'utf8');
const scriptCode = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).find((s) => s.includes("HUDCore.registerStyle('mclaren_720s'"))!;
const coreCode = readFileSync(resolve(process.cwd(), '../hud_overlay/shared/hud-core.js'), 'utf8');
const effectsCode = readFileSync(resolve(process.cwd(), '../hud_overlay/shared/artwork-effects.js'), 'utf8');

function mountMclaren(dpr = 1, glow = 1) {
  let w = 918, h = 120, widthWrites = 0, gradCount = 0, hooks: any;
  const stack: Array<{ shadowBlur: number; globalAlpha: number }> = [], blurs: number[] = [], texts: string[] = [];
  const listeners = new Map<string, Set<Function>>(), noop = () => {};
  const ctx: Record<string, any> = {
    shadowColor: '', fillStyle: '', font: '', textAlign: '', _shadowBlur: 0, globalAlpha: 1,
    set shadowBlur(v: number) { this._shadowBlur = v; if (v > 0) blurs.push(v); }, get shadowBlur() { return this._shadowBlur; },
    save() { stack.push({ shadowBlur: this._shadowBlur, globalAlpha: this.globalAlpha }); },
    restore() { const s = stack.pop(); if (s) { this._shadowBlur = s.shadowBlur; this.globalAlpha = s.globalAlpha; } },
    setTransform: noop, clearRect: noop, translate: noop, scale: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, fill: noop, fillRect: noop, drawImage: noop,
    fillText: (t: unknown) => texts.push(String(t)),
    createLinearGradient: () => { gradCount += 1; return { addColorStop: noop }; },
  };
  const canvas: Record<string, any> = { get width() { return w; }, set width(v: number) { widthWrites += 1; w = v; }, get height() { return h; }, set height(v: number) { h = v; }, getContext: () => ctx };
  const el = { style: {}, classList: { add: noop, remove: noop } };
  const doc = { getElementById: (id: string) => (id === 'mclarenCanvas' ? canvas : el) };
  const win: Record<string, any> = {
    devicePixelRatio: dpr, _currentGlowIntensity: glow, _currentHudElements: { showGauge: true },
    addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
    removeEventListener: (t: string, fn: Function) => listeners.get(t)?.delete(fn),
  };
  new Function('window', coreCode)(win);
  new Function('globalThis', effectsCode)(win);
  win.HUDCore.registerStyle = (_: string, style: any) => { hooks = style; };
  win.HUDCore.init = noop;
  const img = { complete: true, naturalWidth: 918, naturalHeight: 120 };
  new Function('window', 'document', 'HUDCore', 'HUDArtwork', 'HUDArtworkEffects', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', scriptCode)(
    win, doc, win.HUDCore, { loadImage: () => img }, win.HUDArtworkEffects, { now: () => 0 }, () => 1, noop,
  );
  return { hooks, ctx, blurs, texts, listeners, metrics: () => ({ w, h, widthWrites, gradCount, stackDepth: stack.length }) };
}

describe('McLaren 720S renderer HiDPI, zero-alloc gradient cache, and lifecycle', () => {
  it('caches track gradients across frames and clamps HiDPI/zoom backing to [1, 3] without steady-state reallocs', () => {
    const f = mountMclaren(2);
    f.hooks.onScale(1.0);
    const writesAfterScale = f.metrics().widthWrites;
    for (const rpm of [2000, 4200, 5800, 7400, 8100, 3600]) f.hooks.onFrame({ rpm, speed_kmh: 180, gear: 4 });
    expect([f.metrics().w, f.metrics().h, f.metrics().widthWrites, f.metrics().gradCount]).toEqual([1836, 240, writesAfterScale, 2]);
    f.hooks.onScale(2.0);
    expect([f.metrics().w, f.metrics().h]).toEqual([2754, 360]);
    expect(f.listeners.get('resize')?.size).toBe(1);
    f.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: true }));
    expect(f.listeners.get('resize')?.size).toBe(1);
    f.listeners.get('message')?.forEach((fn) => fn({ data: { type: 'hud:destroy' } }));
    expect(f.listeners.get('resize')?.size).toBe(0);
  });

  it('scales shadowBlur by DPR and glowIntensity, sanitizes non-finite inputs, and restores ctx on fault', () => {
    const f1 = mountMclaren(1, 1), f2 = mountMclaren(2, 1), f0 = mountMclaren(2, 0);
    for (const f of [f1, f2, f0]) { f.blurs.length = 0; f.hooks.onFrame({ rpm: 7800, speed_kmh: 280, gear: 5 }); }
    expect([Math.max(...f2.blurs) / Math.max(...f1.blurs), f0.blurs.length]).toEqual([2, 0]);
    f1.texts.length = 0;
    f1.hooks.onFrame({ rpm: Number.POSITIVE_INFINITY, speed_kmh: Number.POSITIVE_INFINITY, gear: 3 });
    expect(f1.texts.some((t) => t === 'Infinity' || t === 'NaN')).toBe(false);
    f2.ctx._shadowBlur = 13; f2.ctx.globalAlpha = 0.4;
    f2.ctx.drawImage = () => { throw new Error('simulated blit fault'); };
    expect(() => f2.hooks.onFrame({ rpm: 5000, speed_kmh: 150, gear: 4 })).toThrow('simulated blit fault');
    expect([f2.ctx._shadowBlur, f2.ctx.globalAlpha, f2.metrics().stackDepth]).toEqual([13, 0.4, 0]);
  });
});
