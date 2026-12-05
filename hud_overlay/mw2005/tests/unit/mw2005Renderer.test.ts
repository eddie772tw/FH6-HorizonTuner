import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const scriptCode = [...readFileSync(resolve(process.cwd(), '../hud_overlay/mw2005/index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1]).find((s) => s.includes("HUDCore.registerStyle('mw2005'"))!;

function mountMw2005(initialDpr = 1, glowIntensity?: number, fontPromise?: Promise<unknown>, brokenAsset?: string) {
  let w = 390, h = 390, widthWrites = 0, dialDraws = 0, offscreenCanvases = 0, rafId = 0, now = 1000, hooks: any;
  const stack: Array<{ shadowBlur: number; globalAlpha: number }> = [], blurs: number[] = [], texts: string[] = [], drawnImgs: any[] = [];
  const listeners = new Map<string, Set<Function>>(), rafs = new Map<number, Function>(), noop = () => {};
  const makeCtx = (isDial: boolean) => ({
    shadowColor: '', fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'start', textBaseline: 'alphabetic', _shadowBlur: 0, globalAlpha: 1,
    set shadowBlur(v: number) { this._shadowBlur = v; if (!isDial && v > 0) blurs.push(v); }, get shadowBlur() { return this._shadowBlur; },
    save() { stack.push({ shadowBlur: this._shadowBlur, globalAlpha: this.globalAlpha }); },
    restore() { const s = stack.pop(); if (s) { this._shadowBlur = s.shadowBlur; this.globalAlpha = s.globalAlpha; } },
    setTransform: noop, clearRect: isDial ? () => { dialDraws += 1; } : noop,
    drawImage: (img: any) => { if ('naturalWidth' in img) drawnImgs.push(img); }, fillText: isDial ? noop : (t: string) => texts.push(String(t)), translate: noop, rotate: noop,
  });
  const ctx = makeCtx(false), dialCtx = makeCtx(true);
  const canvas: Record<string, any> = { style: {}, get width() { return w; }, set width(v: number) { widthWrites += 1; w = v; }, get height() { return h; }, set height(v: number) { h = v; }, getContext: () => ctx };
  const doc: Record<string, any> = {
    getElementById: (id: string) => (id === 'mw2005Canvas' ? canvas : id === 'mw2005Container' ? { style: {} } : null),
    createElement: (tag: string) => (tag === 'canvas' ? (offscreenCanvases += 1, { width: 0, height: 0, getContext: () => dialCtx }) : null),
    fonts: fontPromise ? { load: () => fontPromise } : null,
  };
  const win: Record<string, any> = {
    devicePixelRatio: initialDpr, _currentGlowIntensity: glowIntensity, HUDCore: { registerStyle: (_: string, d: any) => { hooks = d; }, init: noop },
    addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
    removeEventListener: (t: string, fn: Function) => listeners.get(t)?.delete(fn),
  };
  class MockImage { complete = true; naturalWidth = 0; onload: (() => void) | null = null; onerror: (() => void) | null = null; set src(v: string) { if (brokenAsset && v.includes(brokenAsset)) this.onerror?.(); else { this.naturalWidth = 2000; this.onload?.(); } } }
  new Function('window', 'document', 'HUDCore', 'Image', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', scriptCode)(
    win, doc, win.HUDCore, MockImage, { now: () => now }, (fn: Function) => (rafs.set(++rafId, fn), rafId), (id: number) => { rafs.delete(id); },
  );
  return { hooks, ctx, blurs, texts, drawnImgs, listeners, rafs, advance: (t: number) => { now = t; const fns = [...rafs.values()]; rafs.clear(); fns.forEach((f) => f(t)); }, metrics: () => ({ w, h, widthWrites, dialDraws, offscreenCanvases, stackDepth: stack.length }) };
}

describe('MW2005 HUD HiDPI cache, LCD calibration, font preload, and lifecycle', () => {
  it('clamps HiDPI + zoom backing to [1, 3], avoids steady-state reallocs, and cleans up on destroy', () => {
    const f = mountMw2005(2), writesAfterInit = f.metrics().widthWrites;
    for (let i = 0; i < 4; i++) f.hooks.onFrame({ rpm: 2500 + i * 750, max_rpm: 8000, speed_kmh: 90 + i * 10, gear: 3 });
    expect([f.metrics().w, f.metrics().h, f.metrics().widthWrites]).toEqual([780, 780, writesAfterInit]);
    f.hooks.onScale(2.0); expect([f.metrics().w, f.metrics().h, f.listeners.get('resize')?.size]).toEqual([1170, 1170, 1]);
    f.hooks.onAnimate(); expect(f.rafs.size).toBe(1);
    f.listeners.get('message')?.forEach((fn) => fn({ data: { type: 'hud:destroy' } })); expect([f.listeners.get('resize')?.size, f.rafs.size]).toEqual([0, 0]);
    f.hooks.onScale(1.0); expect(() => f.hooks.onFrame({ rpm: 4000, gear: 4 })).not.toThrow(); expect(f.metrics().w).toBe(1170);
  });
  it('reuses offscreen dial cache, ignores broken assets, and redraws after fonts load', async () => {
    let resolveFont!: () => void; const fontReady = new Promise<void>((r) => { resolveFont = r; });
    const f = mountMw2005(1, 1, fontReady, 'NOS_TIME.png'), initDraws = f.metrics().dialDraws;
    for (let i = 0; i < 6; i++) f.hooks.onFrame({ rpm: 1500 + i * 900, max_rpm: 8500, speed_kmh: 123, gear: 4 });
    expect([f.metrics().offscreenCanvases, f.metrics().dialDraws, f.drawnImgs.length > 0 && f.drawnImgs.every((img) => img.naturalWidth > 0)]).toEqual([1, initDraws, true]);
    f.hooks.onFrame({ rpm: 7200, max_rpm: 9000, speed_kmh: 214, gear: 5 }); expect(f.metrics().dialDraws).toBe(initDraws + 1);
    f.hooks.onScale(1.5); expect(f.metrics().dialDraws).toBe(initDraws + 2);
    f.texts.length = 0; resolveFont(); await fontReady; await Promise.resolve(); expect(f.texts.slice(-4)).toEqual(['2', '1', '4', 'km/h']);
  });
  it('keeps rendering after persisted pagehide, stops on non-persisted pagehide, and scales shadowBlur', () => {
    const f1 = mountMw2005(1, 1), f2 = mountMw2005(2, 1), f0 = mountMw2005(2, 0);
    for (const f of [f1, f2, f0]) { f.blurs.length = 0; f.hooks.onFrame({ rpm: 7850, max_rpm: 8000, speed_kmh: 245, gear: 5 }); }
    expect([Math.max(...f1.blurs), Math.max(...f2.blurs), Math.max(...f0.blurs)]).toEqual([6, 12, 4]);
    f1.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: true })); f1.hooks.onFrame({ rpm: 3200, speed_kmh: 112, gear: 4 });
    expect(f1.texts.slice(-4)).toEqual(['1', '1', '2', 'km/h']); f1.hooks.onAnimate(); expect(f1.rafs.size).toBe(1);
    f1.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: false })); expect(f1.rafs.size).toBe(0);
    f1.texts.length = 0; f1.hooks.onFrame({ rpm: 4000, speed_kmh: 140, gear: 5 }); expect(f1.texts).toEqual([]);
  });
  it('handles MPH/zero speed, formats gears, sanitizes inputs, restores live telemetry after sweep, and guards ctx', () => {
    const f = mountMw2005(1); f.ctx._shadowBlur = 17; f.ctx.globalAlpha = 0.35;
    f.hooks.onFrame({ rpm: Number.NaN, max_rpm: 0, speed_kmh: 0, speed: 99, gear: 11, displayUnits: { speed: 'mph' } });
    expect([f.texts.slice(-2), f.texts, f.ctx._shadowBlur, f.ctx.globalAlpha, f.metrics().stackDepth]).toEqual([['0', 'MPH'], expect.arrayContaining(['N']), 17, 0.35, 0]);
    f.hooks.onAnimate(); f.advance(1600); f.hooks.onFrame({ rpm: 4500, speed_kmh: 160, speed_mph: 99, gear: 0, displayUnits: { speed: 'mph' } });
    f.texts.length = 0; f.advance(2300); expect([f.texts.slice(-3), f.texts]).toEqual([['9', '9', 'MPH'], expect.arrayContaining(['R'])]);
    f.texts.length = 0; f.hooks.onFrame({ rpm: 1000, speed_kmh: Number.POSITIVE_INFINITY, gear: Number.NaN }, { isMetric: true });
    expect([f.texts.slice(-2), f.texts]).toEqual([['0', 'km/h'], expect.arrayContaining(['N'])]);
    f.ctx.drawImage = () => { throw new Error('simulated blit fault'); };
    expect(() => f.hooks.onFrame({ rpm: 6500, speed_kmh: 180, gear: 4 })).toThrow('simulated blit fault');
    expect([f.ctx._shadowBlur, f.ctx.globalAlpha, f.metrics().stackDepth]).toEqual([17, 0.35, 0]);
  });
});
