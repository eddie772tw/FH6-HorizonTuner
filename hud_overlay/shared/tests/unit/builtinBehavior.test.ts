import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hudRoot = resolve(import.meta.dirname, '../../..');
const { JSDOM } = createRequire(resolve(hudRoot, '../frontend/package.json'))('jsdom');
const openWindows: Window[] = [];

// Load the standalone renderer and HUDCore exactly as its classic script tags specify.
// Keep the iframe document alive and drive its clock independently of the telemetry stream.
function mount(style: string) {
  const dir = resolve(hudRoot, style);
  const dom = new JSDOM(readFileSync(resolve(dir, 'index.html'), 'utf8'), { runScripts: 'outside-only' });
  const win = dom.window;
  openWindows.push(win);
  Object.assign(win, {
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: (paint: FrameRequestCallback) => setTimeout(() => paint(performance.now()), 16),
    cancelAnimationFrame: clearTimeout,
    Path2D: class { arc() {} closePath() {} },
  });
  win.performance.now = () => performance.now();
  win.document.fonts = { load: async () => [], ready: Promise.resolve() };
  // Capture visible text only. Geometry, colours and paint counts are renderer-owned.
  const displayed: string[] = [];
  win.HTMLCanvasElement.prototype.getContext = function () {
    return new Proxy({
      canvas: this,
      clearRect: () => { displayed.length = 0; },
      fillText: (text: unknown) => displayed.push(String(text)),
      measureText: () => ({ width: 20 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  };
  for (const script of win.document.querySelectorAll('script:not([type="module"])')) {
    const src = script.getAttribute('src')?.split('?')[0];
    const source = src ? readFileSync(resolve(dir, src), 'utf8') : script.textContent;
    runInContext(source, dom.getInternalVMContext(), { filename: src || style + '/index.html' });
  }
  function send(type: string, payload = {}) {
    win.dispatchEvent(new win.MessageEvent('message', { data: { type, ...payload } }));
  }
  return { win, send, displayed };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const win of openWindows.splice(0)) win.close();
  vi.useRealTimers();
});

describe('built-in HUD message contracts', () => {
  it.each(['ap1_rev_arc', 'r34_mfd'])('%s holds the latest speed when an older packet arrives', style => {
    const { win, send } = mount(style);
    for (const [timestamp, speed, expected] of [[100, 36, 36], [200, 72, 72], [150, 54, 72], [210, 90, 90]]) {
      send('hud:frame', { data: { TimestampMS: timestamp, IsRaceOn: 1, speed_kmh: speed, SpeedMetersPerSecond: speed / 3.6 } });
      vi.advanceTimersByTime(48);
      const speedText = style === 'ap1_rev_arc'
        ? win.document.querySelector('canvas').getAttribute('aria-label').split(' ')[0]
        : win.document.getElementById('r34DigitalSpeed').textContent;
      expect(Number(speedText)).toBe(expected);
    }
  });

  it.each(['bmw_idrive7', 'ford_gt', 'mclaren_720s'])('%s distinguishes unavailable gear from neutral', style => {
    const { displayed, send } = mount(style);
    send('hud:frame', { data: { gear: 0 } });
    const gearReadout = displayed.indexOf('R');
    expect(gearReadout).toBeGreaterThanOrEqual(0);
    for (const [gear, expected] of [[10, '10'], [255, '—'], [11, 'N'], [null, '—'], ['R', 'R']]) {
      send('hud:frame', { data: { gear } });
      expect(displayed[gearReadout]).toBe(expected);
    }
    // A missing raw channel may arrive with a zero-filled Coordinator display alias.
    send('hud:frame', { data: { sourceTelemetry: {}, gear: 0 } });
    expect(displayed[gearReadout]).toBe('—');
  });

  it.each([
    ['simple', 'legacy'], ['advanced', 'legacy'], ['vfd', 'legacy'], ['vfd', 'optimized'], ['bmw_idrive7', 'legacy'],
  ])('%s (%s) resets motion synchronously after the stream stops', (style, mode) => {
    const { win, send } = mount(style);
    const el = win.document.getElementById('artworkMotion') || win.document.getElementById(win.HUDCore.getActiveStyle().containerId);
    for (const message of ['config', 'hud:elements']) {
      send('config', { data: { vfdRenderMode: mode, elements: { showMotionEffect: true } } });
      send('hud:frame', { data: { accel_x: 22, accel_y: 19, rpm: 4000, maxRpm: 8000 } });
      vi.advanceTimersByTime(16);
      expect(el.style.transform).toContain('translate3d');
      expect(el.style.filter).toContain('blur');
      const elements = { showMotionEffect: false };
      send(message, message === 'config' ? { data: { elements, vfdRenderMode: mode } } : elements);
      expect([el.style.transform, el.style.filter]).toEqual(['none', 'none']);
    }
  });

  it.each([['drift', 'legacy'], ['vfd', 'legacy'], ['vfd', 'optimized']])(
    '%s (%s) releases pending work and ignores late messages in a retained iframe', (style, mode) => {
      const { win, send } = mount(style);
      send('config', { data: { vfdRenderMode: mode } });
      send('hud:animate');
      vi.advanceTimersByTime(32);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      send('hud:destroy');
      expect(win.document.body.childElementCount).toBe(0);
      send('hud:destroy');
      send('hud:animate');
      send('hud:frame', { data: { rpm: 4000 } });
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('activates FM4 with its directory ID and supports its old registry key', () => {
    const { win } = mount('fm4ui');
    const registry = win.HUDCore.getRegistry();
    expect(registry.fm4ui).toBeDefined();
    expect(registry.fm4_re).toBe(registry.fm4ui);
    expect(win.HUDCore.getActiveStyle().containerId).toBe(registry.fm4ui.containerId);
  });
});
