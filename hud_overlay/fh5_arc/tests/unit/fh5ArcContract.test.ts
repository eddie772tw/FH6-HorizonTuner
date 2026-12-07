import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const hudDir = resolve(process.cwd(), '../hud_overlay/fh5_arc');
const indexPath = resolve(hudDir, 'index.html');
const authorPath = resolve(hudDir, 'author.json');

describe('Forza Horizon 5 Arc HUD contract', () => {
  it('has a valid author.json signed by "eddie772tw ft. crosXover"', () => {
    expect(existsSync(authorPath)).toBe(true);
    const authorData = JSON.parse(readFileSync(authorPath, 'utf8'));
    expect(authorData.author).toBe('eddie772tw ft. crosXover');
    expect(typeof authorData.description).toBe('string');
  });

  it('contains valid HTML and registers "fh5_arc" via HUDCore', () => {
    expect(existsSync(indexPath)).toBe(true);
    const html = readFileSync(indexPath, 'utf8');

    expect(html).toContain('id="fh5ArcContainer"');
    expect(html).toContain('id="fh5ArcCanvas"');
    expect(html).toContain("HUDCore.registerStyle('fh5_arc'");
    expect(html).toContain("HUDCore.init('fh5_arc')");
    expect(html).toContain('scaleMultiplier: 1.0');
  });

  it('keeps inline JavaScript syntactically valid', () => {
    const html = readFileSync(indexPath, 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script[^>]*>/gi)]
      .map((m) => m[1])
      .filter((s) => s.trim().length > 0 && !s.includes('src='));

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(() => new Function(script)).not.toThrow();
    }
  });

  it('invokes onFrame safely with canonical telemetry data', async () => {
    const html = readFileSync(indexPath, 'utf8');
    const scriptMatch = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
      .map((m) => m[1])
      .find((s) => s.includes("HUDCore.registerStyle('fh5_arc'"));

    expect(scriptMatch).toBeDefined();

    let registeredDef: any = null;
    const mockHUDCore = {
      registerStyle: (name: string, def: any) => {
        if (name === 'fh5_arc') registeredDef = def;
      },
      init: () => {},
    };

    const visibleText: string[] = [];
    let saveDepth = 0, maxNeedleBlur = 0, dialCreations = 0, throwOnce = false;
    const mockCtx: any = {
      save: () => { saveDepth += 1; },
      restore: () => { saveDepth -= 1; },
      setTransform: () => {},
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      arc: () => {},
      rect: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => { maxNeedleBlur = Math.max(maxNeedleBlur, mockCtx.shadowBlur || 0); },
      fillText: (text: string) => { visibleText.push(text); },
      strokeText: () => { if (throwOnce) { throwOnce = false; throw new Error('draw failure'); } },
      drawImage: () => {},
      moveTo: () => {},
      lineTo: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
      shadowBlur: 0,
      shadowColor: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      font: '',
      textAlign: '',
    };

    const mockCanvas = { getContext: () => mockCtx, width: 380, height: 380 };
    const listeners = new Map<string, Set<Function>>();
    let resolveFonts!: () => void;
    const fontPromise = new Promise<void>((r) => { resolveFonts = r; });
    const loadedFontQueries: string[] = [];

    const mockDocument = {
      fonts: { load: (q: string) => { loadedFontQueries.push(q); return fontPromise; } },
      createElement: () => { dialCreations += 1; return { ...mockCanvas }; },
      getElementById: (id: string) => (id === 'fh5ArcCanvas' ? mockCanvas : id === 'fh5ArcContainer' ? { style: {} } : null),
    };

    let rafId = 0;
    const canceledRafs: number[] = [];
    const mockWindow: any = {
      devicePixelRatio: 1,
      addEventListener: (t: string, fn: Function) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
      removeEventListener: (t: string, fn: Function) => { listeners.get(t)?.delete(fn); },
      requestAnimationFrame: () => ++rafId,
      cancelAnimationFrame: (id: number) => { canceledRafs.push(id); },
    };

    const mockPerformance = {
      now: () => 1000,
    };

    const runner = new Function(
      'window',
      'document',
      'HUDCore',
      'performance',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      scriptMatch!
    );
    runner(mockWindow, mockDocument, mockHUDCore, mockPerformance, mockWindow.requestAnimationFrame, mockWindow.cancelAnimationFrame);

    expect(registeredDef).toBeDefined();
    expect(typeof registeredDef.onFrame).toBe('function');

    // Run onFrame with full sample data
    expect(() => {
      registeredDef.onFrame(
        {
          rpm: 6500,
          maxRpm: 8500,
          speed_kmh: 195,
          gear: 4,
          accel: 240,
          brake: 20,
        },
        { isMetric: true, redlineRpm: 7800 }
      );
    }).not.toThrow();
    expect(visibleText).toEqual(expect.arrayContaining(['195', 'KM/H', '4']));
    expect(saveDepth).toBe(0);

    visibleText.length = 0;
    registeredDef.onFrame({ rpm: 2500, max_rpm: 8500, speed_kmh: 100, speed_mph: 62, gear: 11 }, { isMetric: false });
    expect(visibleText).toEqual(expect.arrayContaining(['62', 'MPH', 'N']));

    // Verify reverse gear speed magnitude, handbrake and onMedia
    expect(() => {
      registeredDef.onFrame({ rpm: 900, max_rpm: 8500, speed_kmh: -10, gear: 0, handbrake: 1 }, { isMetric: true });
    }).not.toThrow();
    expect(visibleText).toEqual(expect.arrayContaining(['10', 'R', '(P) HANDBRAKE']));

    if (registeredDef.onMedia) {
      expect(() => {
        registeredDef.onMedia({ success: true, has_media: true, title: 'Horizon Pulse', artist: 'CHVRCHES' });
        visibleText.length = 0;
        registeredDef.onFrame({ rpm: 2500, max_rpm: 8500, speed_kmh: 100, gear: 4 });
        expect(visibleText).not.toContain('Horizon Pulse');
        registeredDef.onElementsChange({ showMedia: true, showPedals: true });
        registeredDef.onFrame({ rpm: 2500, max_rpm: 8500, speed_kmh: 100, gear: 4, accel: 255 });
        expect(visibleText).toContain('Horizon Pulse');
        registeredDef.onMedia({ success: false });
      }).not.toThrow();
    }

    const logicalWidth = mockCanvas.width;
    for (const [deviceRatio, expectedRatio] of [[2, 2], [4, 3], [0.75, 1]]) {
      mockWindow.devicePixelRatio = deviceRatio;
      registeredDef.onFrame({ rpm: 0, speed_kmh: 0, gear: 11 }, { isMetric: true });
      expect(mockCanvas.width).toBe(logicalWidth * expectedRatio);
      expect(mockCanvas.height).toBe(mockCanvas.width);
    }

    // Joint DPR + HUDCore scale backing store and proportional glowIntensity
    mockWindow.devicePixelRatio = 1;
    registeredDef.onScale(1.5);
    expect(mockCanvas.width).toBe(Math.round(380 * 1.5));
    mockWindow.devicePixelRatio = 2;
    registeredDef.onScale(1.5);
    expect(mockCanvas.width).toBe(380 * 3);
    maxNeedleBlur = 0;
    mockWindow._currentGlowIntensity = 0;
    registeredDef.onFrame({ rpm: 4000, max_rpm: 8500, speed_kmh: 120, gear: 3 }, { isMetric: true });
    expect(maxNeedleBlur).toBe(0);
    mockWindow._currentGlowIntensity = 1;
    registeredDef.onFrame({ rpm: 4000, max_rpm: 8500, speed_kmh: 120, gear: 3 }, { isMetric: true });
    expect(maxNeedleBlur).toBeGreaterThan(3);

    // Context save/restore stays balanced even if a mid-frame draw throws
    throwOnce = true;
    expect(() => registeredDef.onFrame({ rpm: 5000, speed_kmh: 214, gear: 4 }, { isMetric: true })).toThrow('draw failure');
    expect(saveDepth).toBe(0);

    // Font preloading invalidates dial cache and preserves latest telemetry frame
    const dialsBeforeFonts = dialCreations;
    visibleText.length = 0;
    resolveFonts();
    await fontPromise;
    await Promise.resolve();
    expect(loadedFontQueries.some((q) => q.includes('ForzaFont'))).toBe(true);
    expect(loadedFontQueries.some((q) => q.includes('ForzaGear'))).toBe(true);
    expect(dialCreations).toBeGreaterThan(dialsBeforeFonts);
    expect(visibleText).toEqual(expect.arrayContaining(['214', '4']));

    // Lifecycle cleanup cancels active sweep RAF and detaches listeners
    registeredDef.onAnimate();
    for (const fn of listeners.get('pagehide') || []) fn({ persisted: false });
    expect(canceledRafs.length).toBeGreaterThan(0);
    expect(listeners.get('resize')?.size ?? 0).toBe(0);
  });
});
