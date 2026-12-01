import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8');
const scriptCode = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m => m[1]).find(s => s.includes("HUDCore.registerStyle('gt7'"))!;

function mountGt7(initialDpr = 1, glowIntensity = 1, failAsset = false) {
  let w = 1740, h = 240, widthWrites = 0, now = 0, nextId = 0, tx = 0, hooks: any, imgCount = 0;
  const stack: any[] = [], blurs: number[] = [], texts: string[] = [], fills: string[] = [], arcs: any[] = [], rafs = new Map<number, Function>(), listeners = new Map<string, Set<Function>>(), noop = () => {};
  const ctx: Record<string, any> = {
    _shadowBlur: 0, globalAlpha: 1, font: '', textAlign: '', textBaseline: '', shadowColor: '', lineWidth: 1, lineCap: 'butt',
    get shadowBlur() { return this._shadowBlur; }, set shadowBlur(v: number) { this._shadowBlur = v; if (v > 0) blurs.push(v); },
    get fillStyle() { return fills.at(-1) ?? ''; }, set fillStyle(v: string) { fills.push(v); },
    save: () => stack.push({ b: ctx._shadowBlur, a: ctx.globalAlpha, tx }),
    restore: () => { const s = stack.pop(); if (s) { ctx._shadowBlur = s.b; ctx.globalAlpha = s.a; tx = s.tx; } },
    setTransform: (a: number) => { tx = 0; if (a === 0) throw new Error('bad xform'); }, translate: (x: number) => { tx += x; },
    clearRect: noop, fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, fill: noop, stroke: noop, drawImage: noop,
    arc: (x: number, y: number, r: number, startAngle: number, endAngle: number) => arcs.push({ x: x + tx, y, r, startAngle, endAngle }),
    fillText: (t: unknown) => texts.push(String(t)),
  };
  const canvas: Record<string, any> = { get width() { return w; }, set width(v: number) { widthWrites++; w = v; }, get height() { return h; }, set height(v: number) { h = v; }, getContext: () => ctx };
  const doc = { getElementById: (id: string) => (id === 'gt7Canvas' ? canvas : id === 'gt7Container' ? { style: {} } : null), fonts: { load: () => Promise.resolve([]) } };
  const win: Record<string, any> = {
    devicePixelRatio: initialDpr, _currentGlowIntensity: glowIntensity,
    addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
    removeEventListener: (t: string, fn: Function) => listeners.get(t)?.delete(fn),
    HUDCore: { registerStyle: (_: string, d: any) => { hooks = d; }, init: noop },
  };
  class MockImage { naturalWidth = 100; onload?: () => void; onerror?: () => void; set src(_: string) { if (failAsset && ++imgCount === 1) { this.naturalWidth = 0; this.onerror?.(); } else this.onload?.(); } }
  const raf = (cb: Function) => { rafs.set(++nextId, cb); return nextId; }, caf = (id: number) => rafs.delete(id);
  new Function('window', 'document', 'HUDCore', 'Image', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', scriptCode)(
    win, doc, win.HUDCore, MockImage, { now: () => now }, raf, caf,
  );
  return { hooks, ctx, blurs, texts, fills, arcs, rafs, listeners, metrics: () => ({ w, h, widthWrites, stackDepth: stack.length }), advance: (t: number) => { now = t; const cbs = [...rafs.values()]; rafs.clear(); cbs.forEach(fn => fn(t)); } };
}

describe('GT7 HUD HiDPI/Zoom backing, boost arc, steer normalization, and lifecycle', () => {
  it('clamps HiDPI + zoom backing to [1, 3], avoids steady-state reallocs, and cancels sweep on destroy', () => {
    const g = mountGt7(2), writesAfterInit = g.metrics().widthWrites;
    for (let i = 0; i < 4; i++) g.hooks.onFrame({ rpm: 3000 + i * 500, speed_kmh: 120, gear: 3 }, {});
    expect([g.metrics().w, g.metrics().h, g.metrics().widthWrites]).toEqual([3480, 480, writesAfterInit]);
    g.hooks.onScale(2.0); expect([g.metrics().w, g.metrics().h]).toEqual([5220, 720]);
    g.hooks.onAnimate(); expect(g.rafs.size).toBe(1);
    g.listeners.get('pagehide')?.forEach(fn => fn({ persisted: true })); expect(g.rafs.size).toBe(1);
    g.listeners.get('pagehide')?.forEach(fn => fn({ persisted: false })); expect([g.rafs.size, g.listeners.get('resize')?.size]).toEqual([0, 0]);
    const dead = mountGt7(1); dead.hooks.onAnimate();
    dead.listeners.get('message')?.forEach(fn => fn({ data: { type: 'hud:destroy' } }));
    dead.hooks.onFrame({ speed_kmh: 210, gear: 5 }, {}); expect([dead.rafs.size, dead.texts.includes('210')]).toEqual([0, false]);
  });
  it('scales shadowBlur with DPR and glowIntensity while keeping text contrast shadows readable', () => {
    const g1 = mountGt7(1, 1), g2 = mountGt7(2, 1), g0 = mountGt7(2, 0), sample = { rpm: 6400, maxRpm: 8000, speed_kmh: 205, gear: 5, steer: 64, boost_psi: 18 };
    for (const g of [g1, g2, g0]) { g.blurs.length = 0; g.hooks.onFrame(sample, {}); }
    expect([Math.max(...g1.blurs), Math.max(...g2.blurs), g2.blurs.includes(8), g0.blurs.includes(12), g0.blurs.includes(8)]).toEqual([6, 12, true, false, true]);
  });
  it('preserves 0 speed, formats units/gears, sanitizes NaN/broken assets, and restores context on error', async () => {
    const g = mountGt7(1, 1, true); await Promise.resolve(); g.ctx._shadowBlur = 17; g.ctx.globalAlpha = 0.35;
    g.hooks.onFrame({ displayUnits: { speed: 'kmh' }, speed_kmh: 0, speed: 99, gear: 11, rpm: Number.NaN, steer: Number.NaN, boost_psi: Number.NaN, temp_fl: Number.NaN }, {});
    expect([g.texts.slice(-3), g.fills.some(c => c.includes('NaN')), g.ctx._shadowBlur, g.ctx.globalAlpha, g.metrics().stackDepth]).toEqual([['0', 'km/h', 'N'], false, 17, 0.35, 0]);
    g.hooks.onFrame({ displayUnits: { speed: 'mph' }, speed_kmh: 100, gear: 0 }, {}); expect(g.texts.slice(-3)).toEqual(['62', 'mph', 'R']);
    g.ctx.drawImage = () => { throw new Error('simulated blit fault'); };
    expect(() => g.hooks.onFrame({ speed_kmh: 88, gear: 2 }, {})).toThrow('simulated blit fault');
    g.ctx.drawImage = () => {}; expect([g.ctx._shadowBlur, g.ctx.globalAlpha, g.metrics().stackDepth]).toEqual([17, 0.35, 0]);
  });
  it('bounds Forza steer within canvas, supports vacuum/car-change boost reset, and restores live telemetry after sweep', () => {
    const g = mountGt7(1);
    for (const steer of [-127, 127]) {
      g.arcs.length = 0; g.hooks.onFrame({ rpm: 5000, steer, Boost: -10, boost_psi: 0, carOrdinal: 1 }, {});
      expect(g.arcs.every(a => Number.isFinite(a.x) && a.x >= 0 && a.x <= 1740)).toBe(true);
      expect(g.arcs.some(a => a.startAngle < Math.PI && Math.abs(a.endAngle - Math.PI) < 1e-6)).toBe(true);
    }
    g.hooks.onFrame({ rpm: 6000, boost_psi: 36, carOrdinal: 1 }, {}); g.arcs.length = 0; g.hooks.onFrame({ rpm: 6000, boost_psi: 14.5, carOrdinal: 1 }, {});
    const oldSpan = g.arcs.find(a => a.endAngle > Math.PI)!.endAngle - Math.PI; g.arcs.length = 0;
    g.hooks.onFrame({ rpm: 6000, boost_psi: 14.5, carOrdinal: 2 }, {});
    expect(g.arcs.find(a => a.endAngle > Math.PI)!.endAngle - Math.PI).toBeGreaterThan(oldSpan);
    g.hooks.onAnimate(); g.advance(400); g.hooks.onFrame({ speed_kmh: 144, gear: 5, rpm: 5100 }, {}); g.advance(1300);
    expect(g.texts.slice(-3)).toEqual(['144', 'km/h', '5']);
  });
});
