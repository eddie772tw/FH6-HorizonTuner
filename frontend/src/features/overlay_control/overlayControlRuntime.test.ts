import { describe, expect, it } from 'vitest';
import {
  applyHudConfigPatch,
  createOverlayControlRuntime,
  normalizeHudRuntimeConfig,
  type OverlayControlTransport,
  type ResponseLike,
} from './overlayControlRuntime';

function response(data: unknown, ok = true, status = 200): ResponseLike {
  return { ok, status, json: async () => data };
}

it.each(['fm4ui', 'fm4_re'])('opens an FM4 config saved with %s under its canonical directory ID', hudStyle => {
  expect(normalizeHudRuntimeConfig({ hudStyle, scale: 1.2 })).toMatchObject({ hudStyle: 'fm4ui', scale: 1.2 });
});

describe('native HUD session reconciliation', () => {
  it('clears a saved open flag after application restart, but preserves a visible window on page reload', async () => {
    let disk: Record<string, unknown> = { enabled: true, hudStyle: 'vfd', scale: 1.4, audioHeadScale: 0.8,
      pauseTelemetryViewWhenActive: true, pluginField: { keep: 7 }, elements: { showAudioHead: true } };
    let visible = false;
    const published: Array<{ data: { enabled: boolean } }> = [];
    const transport: OverlayControlTransport = {
      readConfig: async () => response(disk),
      readWindowVisibility: async () => visible,
      saveConfig: async value => { disk = value; return response({ success: true }); },
    };
    const restarted = createOverlayControlRuntime(transport, { postMessage: value => published.push(value as typeof published[number]) });
    await expect(restarted.refresh()).resolves.toBe(true);
    expect(disk).toMatchObject({ enabled: false, scale: 1.4, audioHeadScale: 0.8, pluginField: { keep: 7 }, elements: { showAudioHead: true } });
    expect(published.every(value => value.data.enabled === false)).toBe(true);
    visible = true;
    await restarted.updateConfig({ enabled: true });
    const pageReload = createOverlayControlRuntime(transport);
    await pageReload.refresh();
    expect(pageReload.getSnapshot().config.enabled).toBe(true);
    visible = false;
    const nextLaunch = createOverlayControlRuntime(transport);
    await nextLaunch.refresh();
    expect(nextLaunch.getSnapshot().config.enabled).toBe(false);
    expect(disk).toMatchObject({ enabled: false, audioHeadScale: 0.8, pluginField: { keep: 7 } });
  });

  it('keeps corrected visibility when saving fails and retries through the existing writer', async () => {
    let reject = true;
    let disk: Record<string, unknown> = { enabled: true, audioHeadDeck: 5 };
    const runtime = createOverlayControlRuntime({
      readConfig: async () => response(disk), readWindowVisibility: async () => false,
      saveConfig: async value => {
        if (reject) return response({ success: false, error: 'disk unavailable' });
        disk = value; return response({ success: true });
      },
    });
    await expect(runtime.refresh()).resolves.toBe(false);
    expect(runtime.getSnapshot()).toMatchObject({ config: { enabled: false }, status: 'error', error: 'disk unavailable' });
    reject = false; await expect(runtime.retry()).resolves.toBe(true);
    expect(disk).toMatchObject({ enabled: false, audioHeadDeck: 5 });
  });

  it('does not overwrite saved settings if native visibility cannot be established', async () => {
    let writes = 0;
    const runtime = createOverlayControlRuntime({
      readConfig: async () => response({ enabled: true }),
      readWindowVisibility: async () => { throw new Error('native unavailable'); },
      saveConfig: async () => { writes++; return response({ success: true }); },
    });
    await expect(runtime.refresh()).resolves.toBe(false);
    expect(writes).toBe(0);
    expect(runtime.getSnapshot()).toMatchObject({ status: 'error', error: 'native unavailable' });
  });

  it('rechecks native state instead of accepting an old enabled broadcast', async () => {
    const runtime = createOverlayControlRuntime({
      readConfig: async () => response({ enabled: false }), readWindowVisibility: async () => false,
      saveConfig: async () => response({ success: true }),
    });
    await runtime.refresh();
    runtime.acceptBroadcast({ enabled: true, scale: 4 });
    expect(runtime.getSnapshot().config.enabled).toBe(false);
    await runtime.refresh();
    expect(runtime.getSnapshot().config.enabled).toBe(false);
  });
});

it('migrates legacy independent gauges and preserves shared mappings across main gauge changes', () => {
  const config = normalizeHudRuntimeConfig({ hudStyle: 'auxiliary_gauges', auxGaugeMode: 'blitz', elements: { showGauge: false } });
  expect(config).toMatchObject({ hudStyle: 'vfd', auxGaugeFaces: ['blitz'], auxGaugeEdge: 'right', elements: { showAuxiliaryGauges: false } });
  expect(config).not.toHaveProperty('auxGaugeMode');
  const changed = applyHudConfigPatch(config, {
    hudStyle: 'gt7', auxGaugeFaces: ['aem', 'speedhut'],
    gaugeValueSources: { ...config.gaugeValueSources!, boost: { field: 'power_kw', unit: 'native', label: 'Power' } },
    elements: { showAuxiliaryGauges: true, showGauge: false },
  });
  const broadcast = normalizeHudRuntimeConfig(changed);
  expect(broadcast).toMatchObject({ hudStyle: 'gt7', auxGaugeFaces: ['aem', 'speedhut'], gaugeValueSources: { boost: { field: 'power_kw', label: 'Power' } }, elements: { showGauge: false, showAuxiliaryGauges: true } });
});

it('normalizes independent selection, arrangement and offsets without coupling visibility to the main gauge', () => {
  const config = normalizeHudRuntimeConfig({
    auxGaugeFaces: ['aem', 'bad', 'aem', 'defi'], auxGaugeMaxPerRow: 99,
    auxGaugeOrientation: 'bad', auxGaugeEdge: 'bad', auxGaugeOffset: -1, auxGaugeCenterOffset: -9999,
    elements: { showAuxiliaryGauges: 'true' },
  });
  expect(config).toMatchObject({ auxGaugeFaces: ['aem', 'defi'], auxGaugeMaxPerRow: 5,
    auxGaugeOrientation: 'horizontal', auxGaugeEdge: 'right', auxGaugeOffset: 0, auxGaugeCenterOffset: -4000,
    elements: { showAuxiliaryGauges: false } });
  expect(normalizeHudRuntimeConfig({ auxGaugeFaces: [], auxGaugeMaxPerRow: '2' })).toMatchObject({ auxGaugeFaces: [], auxGaugeMaxPerRow: 3 });
});

it('hides deferred subsystem selections without dropping retained module settings', () => {
  for (const hudStyle of ['minimap_overlay', 'touge_pacenotes', 'telemetry_cards', 'speed_effects']) {
    expect(normalizeHudRuntimeConfig({ hudStyle, minimapMode: 'north_up', pluginKey: 'keep' })).toMatchObject({
      hudStyle: 'vfd', minimapMode: 'north_up', pluginKey: 'keep',
    });
  }
  expect(normalizeHudRuntimeConfig({ hudStyle: 'vfd' }).hudStyle).toBe('vfd');
});

it('migrates the legacy controller to a telemetry card and preserves visibility and layout across gauge changes', () => {
  const legacy = normalizeHudRuntimeConfig({ hudStyle: 'gamepad_overlay', gamepadLayout: 'dualsense', elements: { showGauge: true } });
  expect(legacy).toMatchObject({ hudStyle: 'vfd', gamepadLayout: 'dualsense', gamepadOffsetX: 0, gamepadOffsetY: 0, elements: { showTeleGamepad: true } });
  expect(normalizeHudRuntimeConfig({ gamepadOffsetX: -20, gamepadOffsetY: 12.5 })).toMatchObject({ gamepadOffsetX: -20, gamepadOffsetY: 12.5 });
  expect(normalizeHudRuntimeConfig({ gamepadOffsetX: 9000, gamepadOffsetY: NaN })).toMatchObject({ gamepadOffsetX: 50, gamepadOffsetY: 0 });
  expect(applyHudConfigPatch(legacy, { hudStyle: 'gt7', elements: { showGauge: false } })).toMatchObject({
    hudStyle: 'gt7', gamepadLayout: 'dualsense', elements: { showTeleGamepad: true, showGauge: false },
  });
  expect(normalizeHudRuntimeConfig({ hudStyle: 'gamepad_overlay', elements: { showTeleGamepad: false } }).elements.showTeleGamepad).toBe(false);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(nextResolve => { resolve = nextResolve; });
  return { promise, resolve };
}

function createTransport(overrides: Partial<OverlayControlTransport> = {}): OverlayControlTransport {
  return {
    readConfig: async () => response({ enabled: true, hudStyle: 'vfd', pluginField: { source: 'server' } }),
    saveConfig: async () => response({ success: true }),
    ...overrides,
  };
}

async function flushTasks() {
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('overlay control runtime', () => {
  it('queues nested gauge-source edits without overwriting other fields or cross-tab visibility changes', async () => {
    const pending = deferred<ResponseLike>();
    const writes: unknown[] = [];
    const runtime = createOverlayControlRuntime(createTransport({
      saveConfig: async config => { writes.push(structuredClone(config)); return writes.length === 1 ? pending.promise : response({ success: true }); },
    }));
    await runtime.refresh();
    const first = runtime.updateConfig({ gaugeValueSources: { boost: { label: 'Custom boost' } } });
    await flushTasks();
    const second = runtime.updateConfig({ elements: { showAudioHead: true, showAuxiliaryGauges: false }, audioHeadScale: 1.5 });
    const third = runtime.updateConfig({ gaugeValueSources: { boost: { field: 'boost_bar', unit: 'bar' }, oilTemperature: { label: 'Custom temperature' } } });
    pending.resolve(response({ success: true }));
    await Promise.all([first, second, third]);
    expect(writes.at(-1)).toMatchObject({
      gaugeValueSources: { boost: { label: 'Custom boost', field: 'boost_bar', unit: 'bar' },
        oilTemperature: { label: 'Custom temperature', field: 'tire_temp_avg', unit: 'F' },
        waterTemperature: { field: 'tire_temp_avg', unit: 'F' } },
      audioHeadScale: 1.5, elements: { showAudioHead: true, showAuxiliaryGauges: false }, pluginField: { source: 'server' },
    });
    expect(runtime.getSnapshot().status).toBe('ready');
  });

  it('migrates shared audio scaling once and preserves independent values across edits and reloads', () => {
    for (const input of [
      { hudStyle: 'audio_head', scale: 1.4 },
      { hudStyle: 'vfd', scale: 1.4, audioHeadDeck: 6, elements: { showAudioHead: false } },
    ]) {
      const migrated = normalizeHudRuntimeConfig(input);
      expect(migrated.audioHeadScale).toBe(1.4);
      const changedGauge = applyHudConfigPatch(migrated, { scale: 0.8, elements: { showGauge: false } });
      const changedAudio = applyHudConfigPatch(changedGauge, { audioHeadScale: 1.75 });
      expect(normalizeHudRuntimeConfig(JSON.parse(JSON.stringify(changedAudio))))
        .toMatchObject({ scale: 0.8, audioHeadScale: 1.75, elements: { showGauge: false } });
    }
    expect(normalizeHudRuntimeConfig({ hudStyle: 'vfd', scale: 1.4 }).audioHeadScale).toBe(1);
  });

  it.each([[null, 1], [NaN, 1], ['1.5', 1], [0, 1], [-2, 1], [0.1, 0.5], [9, 2]])(
    'normalizes independent audio scale %j without following the main gauge', (audioHeadScale, expected) => {
      expect(normalizeHudRuntimeConfig({ scale: 1.8, audioHeadScale }).audioHeadScale).toBe(expected);
    });

  it('migrates an auxiliary-only selection and keeps auxiliary visibility independent of gauge changes', () => {
    const migrated = normalizeHudRuntimeConfig({
      hudStyle: 'audio_head', audioHeadDeck: 6, elements: { showGauge: true }, pluginField: 42,
    });
    expect(migrated.hudStyle).toBe('vfd');
    expect(migrated.elements.showAudioHead).toBe(true);
    expect(migrated.audioHeadDeck).toBe(6);
    const changed = applyHudConfigPatch(migrated, { hudStyle: 'gt7', elements: { showGauge: false } });
    expect(changed.hudStyle).toBe('gt7');
    expect(changed.elements.showGauge).toBe(false);
    expect(changed.elements.showAudioHead).toBe(true);
    expect(changed.pluginField).toBe(42);
    const hidden = applyHudConfigPatch(changed, { elements: { showAudioHead: false } });
    expect(hidden.hudStyle).toBe('gt7');
    expect(hidden.elements.showAudioHead).toBe(false);
    expect(normalizeHudRuntimeConfig({ hudStyle: 'audio_head', elements: { showGauge: false } }).elements.showAudioHead).toBe(false);
  });

  it.each(['left', 'right', 'top', 'bottom'] as const)('preserves %s auxiliary alignment across nested edits', edge => {
    const config = normalizeHudRuntimeConfig({
      hudStyle: 'vfd', audioHeadEdge: edge, audioHeadOffset: 24, audioHeadCenterOffset: -32,
    });
    const changed = applyHudConfigPatch(config, { elements: { showAudioHead: true } });
    expect(changed).toMatchObject({ hudStyle: 'vfd', audioHeadEdge: edge, audioHeadOffset: 24, audioHeadCenterOffset: -32 });
  });

  it('bounds auxiliary position fields and rejects invalid persisted values', () => {
    expect(normalizeHudRuntimeConfig({ audioHeadDeck: 99, audioHeadEdge: 'invalid', audioHeadOffset: -20, audioHeadCenterOffset: 9000 }))
      .toMatchObject({ audioHeadDeck: 8, audioHeadEdge: 'left', audioHeadOffset: 0, audioHeadCenterOffset: 4000 });
    expect(normalizeHudRuntimeConfig({ audioHeadDeck: '3', audioHeadOffset: Infinity, audioHeadCenterOffset: null }))
      .toMatchObject({ audioHeadDeck: 0, audioHeadOffset: 0, audioHeadCenterOffset: 0 });
    expect(normalizeHudRuntimeConfig({ hudStyle: 'audio_head', elements: { showAudioHead: false } }).elements.showAudioHead).toBe(false);
  });

  it.each([
    [undefined, 'C'], [null, 'C'], ['', 'C'], ['c', 'C'], ['f', 'C'],
    ['°F', 'C'], ['K', 'C'], [true, 'C'], [32, 'C'], [{}, 'C'], [[], 'C'],
    ['C', 'C'], ['F', 'F'],
  ])('normalizes HUD temperature %j to %s without changing other unit values', (temperature, expected) => {
    const normalized = normalizeHudRuntimeConfig({
      units: { speed: 'mph', boostPressure: 'psi', torque: 'lbft', power: 'kw', temperature },
    });
    expect(normalized.units).toEqual({
      speed: 'mph', boostPressure: 'psi', torque: 'lbft', power: 'kw', temperature: expected,
    });
  });

  it('defaults legacy HUD configs without temperature to Celsius', () => {
    expect(normalizeHudRuntimeConfig({}).units?.temperature).toBe('C');
    expect(normalizeHudRuntimeConfig({ units: { speed: 'mph' } }).units).toEqual({
      speed: 'mph', boostPressure: 'bar', torque: 'nm', power: 'hp', temperature: 'C',
    });
  });

  it('deeply patches typed nested fields while preserving unknown persisted fields and S650 normalization', () => {
    const runtime = createOverlayControlRuntime(createTransport());
    const persistedConfig = {
      ...runtime.getSnapshot().config,
      elements: { ...runtime.getSnapshot().config.elements, pluginElement: { retained: true } },
      units: { ...runtime.getSnapshot().config.units!, temperature: 'F' as const, pluginUnit: { retained: true } },
      pluginField: { nested: { retained: true } },
    };
    const patched = applyHudConfigPatch(persistedConfig, {
      hudStyle: 's650_normal',
      elements: { showGauge: false },
      units: { speed: 'mph' },
    });

    expect(patched.hudStyle).toBe('s650_hmi');
    expect(patched.s650Theme).toBe('normal');
    expect(patched.elements.showGauge).toBe(false);
    expect(patched.elements.showSpeed).toBe(true);
    expect(patched.units?.speed).toBe('mph');
    expect(patched.units?.power).toBe('hp');
    expect(patched.units?.temperature).toBe('F');
    expect((patched.elements as Record<string, unknown>).pluginElement).toEqual({ retained: true });
    expect((patched.units as Record<string, unknown>).pluginUnit).toEqual({ retained: true });
    expect(patched.pluginField).toEqual({ nested: { retained: true } });
  });

  it('retries a failed initial read without POSTing defaults or replacing the authoritative enabled config', async () => {
    const requests = [
      response({ error: 'offline' }, false, 503),
      response({ enabled: true, hudStyle: 'vfd', pluginField: { source: 'persisted' } }),
    ];
    const saved: unknown[] = [];
    const channelMessages: unknown[] = [];
    const runtime = createOverlayControlRuntime(createTransport({
      readConfig: async () => requests.shift()!,
      saveConfig: async config => {
        saved.push(config);
        return response({ success: true });
      },
    }), { postMessage: message => channelMessages.push(message) });

    runtime.setEffectiveUnits({ speed: 'mph', boostPressure: 'psi', torque: 'lbft', power: 'kw', temperature: 'F' });
    expect(channelMessages).toHaveLength(0);
    await expect(runtime.refresh()).resolves.toBe(false);
    await expect(runtime.retry()).resolves.toBe(true);

    expect(saved).toHaveLength(0);
    expect(runtime.getSnapshot().config).toMatchObject({ enabled: true, pluginField: { source: 'persisted' } });
    expect(channelMessages).toEqual([{
      type: 'config',
      data: expect.objectContaining({ enabled: true, effectiveUnit: 'mph', effectiveUnits: { speed: 'mph', boostPressure: 'psi', torque: 'lbft', power: 'kw', temperature: 'F' } }),
    }]);
  });

  it('inherits app temperature live while preserving independent units through saves and reloads', async () => {
    let persisted: unknown = { followAppUnits: true, units: { temperature: 'C' } };
    const transport = createTransport({
      readConfig: async () => response(persisted),
      saveConfig: async config => {
        persisted = JSON.parse(JSON.stringify(config));
        return response({ success: true });
      },
    });
    const channelMessages: unknown[] = [];
    const channel = { postMessage: (message: unknown) => channelMessages.push(message) };
    const runtime = createOverlayControlRuntime(transport, channel);
    const appUnits = { speed: 'mph', boostPressure: 'psi', torque: 'lbft', power: 'kw', temperature: 'F' } as const;
    const expectTemperature = (temperature: 'C' | 'F') => {
      expect(channelMessages.at(-1)).toMatchObject({
        type: 'config', data: { effectiveUnits: { temperature } },
      });
    };
    runtime.setEffectiveUnits(appUnits);
    await expect(runtime.refresh()).resolves.toBe(true);
    expectTemperature('F');
    expect(runtime.getSnapshot().config.units?.temperature).toBe('C');

    runtime.setEffectiveUnits({ ...appUnits, temperature: 'C' });
    expectTemperature('C');
    await expect(runtime.updateConfig({ followAppUnits: false, units: { temperature: 'F' } })).resolves.toBe(true);
    expectTemperature('F');
    await flushTasks();
    expect(persisted).toMatchObject({ followAppUnits: false, units: { temperature: 'F' } });
    expect(persisted).not.toHaveProperty('effectiveUnit');
    expect(persisted).not.toHaveProperty('effectiveUnits');

    const reloaded = createOverlayControlRuntime(transport, channel);
    reloaded.setEffectiveUnits({ ...appUnits, temperature: 'C' });
    await expect(reloaded.refresh()).resolves.toBe(true);
    expectTemperature('F');
    expect(reloaded.getSnapshot().config.units?.temperature).toBe('F');

    await expect(reloaded.updateConfig({ followAppUnits: true })).resolves.toBe(true);
    expectTemperature('C');
    reloaded.setEffectiveUnits(appUnits);
    expectTemperature('F');
    reloaded.setEffectiveUnits({ ...appUnits, temperature: 'invalid' as 'C' });
    expectTemperature('C');
    reloaded.setEffectiveUnits(appUnits);
    reloaded.setEffectiveUnits({ ...appUnits, temperature: undefined as unknown as 'C' });
    expectTemperature('C');
    await flushTasks();
    await expect(reloaded.updateConfig({ followAppUnits: false })).resolves.toBe(true);
    expectTemperature('F');
    await flushTasks();
    expect(persisted).not.toHaveProperty('effectiveUnits');
  });

  it('waits for an authoritative base before applying a local patch, retaining unknown nested config', async () => {
    const initialRead = deferred<ResponseLike>();
    const saved: unknown[] = [];
    const runtime = createOverlayControlRuntime(createTransport({
      readConfig: async () => initialRead.promise,
      saveConfig: async config => {
        saved.push(config);
        return response({ success: true });
      },
    }));

    const update = runtime.updateConfig({ scale: 1.25, elements: { showGauge: false } });
    await Promise.resolve();
    expect(saved).toHaveLength(0);

    initialRead.resolve(response({
      enabled: true,
      hudStyle: 'vfd',
      elements: { showSpeed: false },
      pluginField: { nested: 'keep' },
    }));
    await expect(update).resolves.toBe(true);

    expect(saved).toEqual([expect.objectContaining({
      enabled: true,
      scale: 1.25,
      pluginField: { nested: 'keep' },
      elements: expect.objectContaining({ showGauge: false, showSpeed: false }),
    })]);
  });

  it('serializes fast patches from the latest snapshot and does not persist renderer-only units', async () => {
    const first = deferred<ResponseLike>();
    const second = deferred<ResponseLike>();
    const saved: Array<Record<string, unknown>> = [];
    let authoritative: Record<string, unknown> = { enabled: true, hudStyle: 'vfd', pluginField: 'retained' };
    const runtime = createOverlayControlRuntime(createTransport({
      readConfig: async () => response(authoritative),
      saveConfig: async config => {
        saved.push(config);
        authoritative = config;
        return saved.length === 1 ? first.promise : second.promise;
      },
    }));
    await expect(runtime.refresh()).resolves.toBe(true);

    const saveScale = runtime.updateConfig({ scale: 1.4 });
    const saveElement = runtime.updateConfig({ elements: { showGauge: false } });
    await Promise.resolve();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ scale: 1.4, pluginField: 'retained' });
    expect(saved[0]).not.toHaveProperty('effectiveUnit');
    expect(saved[0]).not.toHaveProperty('effectiveUnits');

    first.resolve(response({ success: true }));
    await flushTasks();
    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({
      scale: 1.4,
      elements: expect.objectContaining({ showGauge: false }),
      pluginField: 'retained',
    });

    second.resolve(response({ success: true }));
    await expect(saveScale).resolves.toBe(true);
    await expect(saveElement).resolves.toBe(true);
    expect(runtime.getSnapshot()).toMatchObject({ status: 'ready', pendingWrites: 0 });
  });

  it('rejects a GET that began while a write was pending, then reconciles from the completed authority', async () => {
    const staleRead = deferred<ResponseLike>();
    const pendingSave = deferred<ResponseLike>();
    let reads = 0;
    let authoritative: Record<string, unknown> = { enabled: true, hudStyle: 'vfd', scale: 1, pluginField: 'keep' };
    const runtime = createOverlayControlRuntime(createTransport({
      readConfig: async () => {
        reads += 1;
        return reads === 2 ? staleRead.promise : response(authoritative);
      },
      saveConfig: async config => {
        authoritative = config;
        return pendingSave.promise;
      },
    }));
    await expect(runtime.refresh()).resolves.toBe(true);

    const write = runtime.updateConfig({ enabled: false, scale: 1.25 });
    await Promise.resolve();
    const refreshDuringWrite = runtime.refresh();
    pendingSave.resolve(response({ success: true }));
    await expect(write).resolves.toBe(true);

    staleRead.resolve(response({ enabled: true, hudStyle: 'vfd', scale: 0.5, pluginField: 'stale' }));
    await expect(refreshDuringWrite).resolves.toBe(false);
    await flushTasks();

    expect(runtime.getSnapshot().config).toMatchObject({ enabled: false, scale: 1.25, pluginField: 'keep' });
    expect(reads).toBe(3);
  });

  it('invalidates an in-flight GET when an external authoritative config is accepted', async () => {
    const staleRead = deferred<ResponseLike>();
    const configA = {
      enabled: false,
      hudStyle: 'vfd',
      scale: 1,
      pluginField: { source: 'A' },
      elements: { showSpeed: true, pluginElement: { source: 'A' } },
    };
    const configB = {
      enabled: true,
      hudStyle: 'vfd',
      scale: 1,
      pluginField: { source: 'B' },
      elements: { showSpeed: false, pluginElement: { source: 'B' } },
    };
    let reads = 0;
    let authoritative: Record<string, unknown> = configA;
    const saved: Array<Record<string, unknown>> = [];
    const runtime = createOverlayControlRuntime(createTransport({
      readConfig: async () => {
        reads += 1;
        return reads === 2 ? staleRead.promise : response(authoritative);
      },
      saveConfig: async config => {
        saved.push(config);
        authoritative = config;
        return response({ success: true });
      },
    }));
    await expect(runtime.refresh()).resolves.toBe(true);

    const pendingRefresh = runtime.refresh();
    runtime.acceptBroadcast(configB);
    expect(runtime.getSnapshot().config).toMatchObject({
      enabled: true,
      pluginField: { source: 'B' },
      elements: expect.objectContaining({ showSpeed: false, pluginElement: { source: 'B' } }),
    });

    staleRead.resolve(response(configA));
    await expect(pendingRefresh).resolves.toBe(false);
    expect(runtime.getSnapshot().config).toMatchObject({ pluginField: { source: 'B' } });

    await expect(runtime.updateConfig({ scale: 1.25 })).resolves.toBe(true);
    expect(saved).toEqual([expect.objectContaining({
      enabled: true,
      scale: 1.25,
      pluginField: { source: 'B' },
      elements: expect.objectContaining({ showSpeed: false, pluginElement: { source: 'B' } }),
    })]);
  });

  it('treats rejected save responses as unsaved, then retries the current authoritative snapshot', async () => {
    let attempts = 0;
    const runtime = createOverlayControlRuntime(createTransport({
      saveConfig: async () => {
        attempts += 1;
        return attempts === 1 ? response({ error: 'disk unavailable', success: false }) : response({ success: true });
      },
    }));
    await expect(runtime.refresh()).resolves.toBe(true);

    await expect(runtime.updateConfig({ scale: 1.6 })).resolves.toBe(false);
    expect(runtime.getSnapshot()).toMatchObject({ status: 'error', pendingWrites: 0 });
    expect(runtime.getSnapshot().error).toContain('disk unavailable');

    await expect(runtime.retry()).resolves.toBe(true);
    expect(runtime.getSnapshot()).toMatchObject({ status: 'ready', pendingWrites: 0, error: null });
  });
});
