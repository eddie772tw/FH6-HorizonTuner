import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const html = readFileSync(resolve(process.cwd(), '../hud_overlay/vfd/index.html'), 'utf8');
const scriptCode = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).find((s) => s.includes("HUDCore.registerStyle('vfd'"))!;
const coreCode = readFileSync(resolve(process.cwd(), '../hud_overlay/shared/hud-core.js'), 'utf8');
const effectsCode = readFileSync(resolve(process.cwd(), '../hud_overlay/shared/artwork-effects.js'), 'utf8');

function mountVfd(dpr = 1, glow = 1) {
  let w = 1120, h = 520, widthWrites = 0, hooks: any, rafId = 0;
  const stack: Array<{ shadowBlur: number; globalAlpha: number }> = [], blurs: number[] = [], texts: Array<{ t: string; alpha: number }> = [];
  const listeners = new Map<string, Set<Function>>(), rafs = new Map<number, Function>(), noop = () => {};
  const makeCtx = () => ({
    shadowColor: '', fillStyle: '', strokeStyle: '', font: '', textAlign: '', textBaseline: '', lineWidth: 1,
    _shadowBlur: 0, globalAlpha: 1,
    set shadowBlur(v: number) { this._shadowBlur = v; if (v > 0) blurs.push(v); }, get shadowBlur() { return this._shadowBlur; },
    save() { stack.push({ shadowBlur: this._shadowBlur, globalAlpha: this.globalAlpha }); },
    restore() { const s = stack.pop(); if (s) { this._shadowBlur = s.shadowBlur; this.globalAlpha = s.globalAlpha; } },
    setTransform: noop, clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, rect: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, drawImage: noop,
    fillText(t: unknown) { texts.push({ t: String(t), alpha: this.globalAlpha }); },
  });
  const ctx = makeCtx(), staticCtx = makeCtx();
  const canvas: Record<string, any> = { get width() { return w; }, set width(v: number) { widthWrites += 1; w = v; }, get height() { return h; }, set height(v: number) { h = v; }, getContext: () => ctx };
  const staticCanvas: Record<string, any> = { width: 1120, height: 520, getContext: () => staticCtx };
  const el = { style: {}, classList: { add: noop, remove: noop } };
  const doc = { body: { innerHTML: '' }, getElementById: (id: string) => (id === 'vfdCanvas' ? canvas : el), createElement: () => staticCanvas, fonts: { load: () => Promise.resolve([]) } };
  const win: Record<string, any> = {
    devicePixelRatio: dpr, _currentGlowIntensity: glow, _currentFullConfig: { glowIntensity: glow, vfdRenderMode: 'optimized' }, _currentHudElements: { showGauge: true },
    addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
    removeEventListener: (t: string, fn: Function) => listeners.get(t)?.delete(fn),
  };
  new Function('window', 'document', coreCode)(win, doc);
  new Function('globalThis', effectsCode)(win);
  const origRegister = win.HUDCore.registerStyle;
  win.HUDCore.registerStyle = (id: string, style: any) => { hooks = style; origRegister(id, style); };
  const raf = (fn: Function) => { const id = ++rafId; rafs.set(id, fn); return id; };
  const cancelRaf = (id: number) => { rafs.delete(id); };
  new Function('window', 'document', 'HUDCore', 'HUDArtworkEffects', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', scriptCode)(
    win, doc, win.HUDCore, win.HUDArtworkEffects, { now: () => 0 }, raf, cancelRaf, () => 1, noop,
  );
  const flushRaf = () => { const pending = [...rafs.values()]; rafs.clear(); pending.forEach((fn) => fn(0)); };
  return { hooks, ctx, blurs, texts, listeners, flushRaf, metrics: () => ({ w, h, sw: staticCanvas.width, sh: staticCanvas.height, widthWrites, stackDepth: stack.length }) };
}

describe('VFD HUD HiDPI backing sync, proportional glow, batching, and lifecycle', () => {
  it('syncs main and static layer canvases to clamped HiDPI/zoom without steady-state reallocs and cleans up on destroy', () => {
    const f = mountVfd(2, 1);
    f.hooks.onInit({ isMetric: true }); f.hooks.onScale(1.0); f.flushRaf();
    const writesAfterScale = f.metrics().widthWrites;
    for (const rpm of [2000, 4800, 6400, 7900]) { f.hooks.onFrame({ rpm, maxRpm: 8500, speed_kmh: 190, gear: 4, throttle: 0.9, boost: 1.2 }, { isMetric: true }); f.flushRaf(); }
    expect([f.metrics().w, f.metrics().h, f.metrics().sw, f.metrics().sh, f.metrics().widthWrites]).toEqual([2240, 1040, 2240, 1040, writesAfterScale]);
    f.hooks.onScale(2.0); f.flushRaf();
    expect([f.metrics().w, f.metrics().h, f.metrics().sw, f.metrics().sh]).toEqual([3360, 1560, 3360, 1560]);
    expect(f.listeners.get('resize')?.size).toBe(1);
    f.listeners.get('pagehide')?.forEach((fn) => fn({ persisted: true }));
    expect(f.listeners.get('resize')?.size).toBe(1);
    f.listeners.get('message')?.forEach((fn) => fn({ data: { type: 'hud:destroy' } }));
    expect(f.listeners.get('resize')?.size).toBe(0);
  });

  it('scales all shadowBlur proportionally, prevents alpha leak, sanitizes non-finite inputs, and restores ctx on fault', () => {
    const f1 = mountVfd(1, 1), f2 = mountVfd(2, 1), f0 = mountVfd(2, 0);
    const hotFrame = { rpm: 8100, maxRpm: 8500, speed_kmh: 250, gear: 5, throttle: 0.95, brake: 0.95, boost: 1.5 };
    for (const f of [f1, f2, f0]) { f.hooks.onInit({ isMetric: true }); f.blurs.length = 0; f.hooks.onFrame(hotFrame, { isMetric: true }); f.flushRaf(); }
    expect([Math.max(...f2.blurs) / Math.max(...f1.blurs), f0.blurs.length]).toEqual([2, 0]);
    expect(f1.texts.find((x) => x.t === 'L')?.alpha).toBe(1);
    f1.texts.length = 0;
    f1.hooks.onFrame({ rpm: Number.POSITIVE_INFINITY, maxRpm: Number.NaN, speed_kmh: Number.POSITIVE_INFINITY, gear: 3 }); f1.flushRaf();
    expect(f1.texts.some((x) => x.t.includes('Infinity') || x.t.includes('NaN'))).toBe(false);
    f2.ctx._shadowBlur = 13; f2.ctx.globalAlpha = 0.4;
    f2.ctx.drawImage = () => { throw new Error('simulated blit fault'); };
    f2.hooks.onFrame(hotFrame);
    expect(() => f2.flushRaf()).toThrow('simulated blit fault');
    expect([f2.ctx._shadowBlur, f2.ctx.globalAlpha, f2.metrics().stackDepth]).toEqual([13, 0.4, 0]);
  });
});
