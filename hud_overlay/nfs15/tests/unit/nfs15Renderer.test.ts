import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const scriptCode = [...readFileSync(resolve(process.cwd(), '../hud_overlay/nfs15/index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1]).find((s) => s.includes("HUDCore.registerStyle('nfs15'"))!;
const coreCode = readFileSync(resolve(process.cwd(), '../hud_overlay/shared/hud-core.js'), 'utf8');

function mountNfs15(initialDpr = 1, glowIntensity?: number, brokenAsset?: string) {
  let w = 331, h = 320, widthWrites = 0, rafId = 0, now = 1000, hooks: any;
  const stack: Array<{ shadowBlur: number; globalAlpha: number }> = [], blurs: number[] = [], rotations: number[] = [];
  const draws: Array<{ src: string; x: number; y: number; w: number; h: number }> = [], srcs: string[] = [];
  const listeners = new Map<string, Set<Function>>(), rafs = new Map<number, Function>(), noop = () => {};
  const ctx: Record<string, any> = {
    shadowColor: '', fillStyle: '', strokeStyle: '', lineWidth: 1, _shadowBlur: 0, globalAlpha: 1,
    set shadowBlur(v: number) { this._shadowBlur = v; if (v > 0) blurs.push(v); }, get shadowBlur() { return this._shadowBlur; },
    save() { stack.push({ shadowBlur: this._shadowBlur, globalAlpha: this.globalAlpha }); },
    restore() { const s = stack.pop(); if (s) { this._shadowBlur = s.shadowBlur; this.globalAlpha = s.globalAlpha; } },
    setTransform: noop, clearRect: noop, translate: noop, rotate: (rad: number) => rotations.push(rad),
    drawImage: (img: any, x = 0, y = 0, dw = 0, dh = 0) => { if ('src' in img) draws.push({ src: img.src, x, y, w: dw, h: dh }); },
  };
  const canvas: Record<string, any> = { style: {}, get width() { return w; }, set width(v: number) { widthWrites += 1; w = v; }, get height() { return h; }, set height(v: number) { h = v; }, getContext: () => ctx };
  const doc = { getElementById: (id: string) => (id === 'nfs15Canvas' ? canvas : id === 'nfs15Container' ? { style: {} } : null) };
  const win: Record<string, any> = {
    devicePixelRatio: initialDpr, _currentGlowIntensity: glowIntensity,
    addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
    removeEventListener: (t: string, fn: Function) => listeners.get(t)?.delete(fn),
  };
  new Function('window', coreCode)(win);
  win.HUDCore.registerStyle = (_: string, style: any) => { hooks = style; };
  win.HUDCore.init = noop;
  class MockImage {
    complete = true; naturalWidth = 0; _src = ''; onload: (() => void) | null = null; onerror: (() => void) | null = null;
    get src() { return this._src; }
    set src(v: string) { this._src = v; srcs.push(v); if (brokenAsset && v.includes(brokenAsset)) this.onerror?.(); else { this.naturalWidth = 331; this.onload?.(); } }
  }
  new Function('window', 'document', 'HUDCore', 'Image', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', scriptCode)(
    win, doc, win.HUDCore, MockImage, { now: () => now }, (fn: Function) => (rafs.set(++rafId, fn), rafId), (id: number) => { rafs.delete(id); },
  );
  return { hooks, ctx, blurs, rotations, draws, srcs, listeners, rafs, advance: (t: number) => { now = t; const fns = [...rafs.values()]; rafs.clear(); fns.forEach((f) => f(t)); }, metrics: () => ({ w, h, widthWrites, stackDepth: stack.length }) };
}

describe('NFS15 HUD HiDPI backing, sprite deduplication, LCD alignment, and lifecycle', () => {
  it('preserves the last reported gear for partial updates without flashing on the first frame', () => {
    const f = mountNfs15();
    f.draws.length = 0;
    f.hooks.onFrame({ rpm: 2400, sourceTelemetry: { Gear: 4 } });
    expect(f.draws.some(({ src }) => src.endsWith('gear/4.png'))).toBe(true);
    expect(f.draws.some(({ src }) => src.endsWith('flash.png'))).toBe(false);
    f.draws.length = 0;
    f.hooks.onFrame({ rpm: 2500 });
    expect(f.draws.some(({ src }) => src.endsWith('gear/4.png'))).toBe(true);
    expect(f.draws.some(({ src }) => src.endsWith('flash.png'))).toBe(false);
    f.draws.length = 0;
    f.hooks.onFrame({ rpm: 2600, Gear: 5 });
    expect(f.draws.some(({ src }) => src.endsWith('gear/5.png'))).toBe(true);
    expect(f.draws.some(({ src }) => src.endsWith('flash.png'))).toBe(true);
  });
  it('clamps HiDPI + zoom backing to [1, 3], avoids steady-state reallocs, and cleans up on destroy', () => {
    const f = mountNfs15(2), writesAfterInit = f.metrics().widthWrites;
    for (let i = 0; i < 4; i++) f.hooks.onFrame({ rpm: 2500 + i * 750, max_rpm: 8000, speed_kmh: 90 + i * 10, gear: 3 });
    expect([f.metrics().w, f.metrics().h, f.metrics().widthWrites]).toEqual([662, 640, writesAfterInit]);
    f.hooks.onScale(2.0); expect([f.metrics().w, f.metrics().h, f.listeners.get('resize')?.size]).toEqual([993, 960, 1]);
    f.hooks.onAnimate(); expect(f.rafs.size).toBe(1);
    f.listeners.get('message')?.forEach((fn) => fn({ data: { type: 'hud:destroy' } })); expect([f.listeners.get('resize')?.size, f.rafs.size]).toEqual([0, 0]);
    f.hooks.onScale(1.0); expect(() => f.hooks.onFrame({ rpm: 4000, gear: 4 })).not.toThrow(); expect(f.metrics().w).toBe(993);
  });
  it('deduplicates sprites, filters broken assets, draws standby on load, and rotates needle monotonically', () => {
    const f = mountNfs15(1, 1, 'chars/nfs15uom/M.png');
    expect([f.srcs.length <= 30, f.srcs.some((s) => s.includes('rev_181.png')), f.srcs.some((s) => s.includes('rev_1.png') || s.includes('revzones/'))]).toEqual([true, true, false]);
    expect(f.draws.some((d) => d.src.includes('gear/n.png')) && f.draws.every((d) => !d.src.includes('uom/M.png'))).toBe(true);
    for (const rpm of [0, 4000, 8000]) f.hooks.onFrame({ rpm, max_rpm: 8000, speed_kmh: 100, gear: 3 });
    expect(f.rotations.slice(-3)).toSatisfy(([a, b, c]: number[]) => a < b && b < c);
  });
  it('renders gear 10 side-by-side, honors MPH/zero speed, aligns readouts symmetrically, and restores live telemetry after sweep', () => {
    const f = mountNfs15(1); f.draws.length = 0; f.hooks.onFrame({ rpm: 6200, maxRpm: 8000, speed_kmh: 318, gear: 10 });
    const g1 = f.draws.find((d) => d.src.includes('gear/1.png'))!, g0 = f.draws.find((d) => d.src.includes('gear/0.png'))!;
    const s3 = f.draws.find((d) => d.src.includes('speed/3.png'))!, s8 = f.draws.find((d) => d.src.includes('speed/8.png'))!, uk = f.draws.find((d) => d.src.includes('uom/K.png'))!;
    expect(g1 && g0 && g1.x + g1.w <= g0.x + 2).toBe(true);
    expect(Math.abs(((s3.x + s8.x + s8.w) / 2) - (uk.x + uk.w / 2))).toBeLessThan(1);
    f.draws.length = 0; f.hooks.onFrame({ rpm: Number.NaN, max_rpm: 0, speed_kmh: 0, speed: 99, gear: 11, displayUnits: { speed: 'mph' } });
    expect([f.draws.some((d) => d.src.includes('speed/0.png')), f.draws.some((d) => d.src.includes('speed/9.png')), f.draws.some((d) => d.src.includes('uom/M.png')), f.draws.some((d) => d.src.includes('gear/n.png'))]).toEqual([true, false, true, true]);
    f.hooks.onAnimate(); f.advance(1600); f.hooks.onFrame({ rpm: 4500, speed_kmh: 160, speed_mph: 99, gear: 0, displayUnits: { speed: 'mph' } });
    f.draws.length = 0; f.advance(2300); expect([f.draws.some((d) => d.src.includes('gear/R.png')), f.draws.some((d) => d.src.includes('speed/9.png'))]).toEqual([true, true]);
  });
  it('scales shadowBlur by DPR and glowIntensity, honors persisted pagehide, and guards ctx on fault', () => {
    const f1 = mountNfs15(1, 1), f2 = mountNfs15(2, 1), f0 = mountNfs15(2, 0);
    for (const f of [f1, f2, f0]) { f.blurs.length = 0; f.hooks.onFrame({ rpm: 8000, max_rpm: 8000, speed_kmh: 245, gear: 5 }); }
    expect([Math.max(...f2.blurs) / Math.max(...f1.blurs), f0.blurs.length]).toEqual([2, 0]);
    f1.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: true })); f1.draws.length = 0; f1.hooks.onFrame({ rpm: 3200, speed_kmh: 112, gear: 4 });
    expect(f1.draws.some((d) => d.src.includes('gear/4.png'))).toBe(true);
    f1.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: false })); f1.draws.length = 0; f1.hooks.onFrame({ rpm: 4000, speed_kmh: 140, gear: 5 });
    expect(f1.draws).toEqual([]);
    f2.ctx._shadowBlur = 17; f2.ctx.globalAlpha = 0.35; f2.ctx.drawImage = () => { throw new Error('simulated blit fault'); };
    expect(() => f2.hooks.onFrame({ rpm: 6500, speed_kmh: 180, gear: 4 })).toThrow('simulated blit fault');
    expect([f2.ctx._shadowBlur, f2.ctx.globalAlpha, f2.metrics().stackDepth]).toEqual([17, 0.35, 0]);
  });
});
