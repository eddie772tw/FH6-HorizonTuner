// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TuningMeasurementStep } from './TuningMeasurementStep';
import { EngineObservationHistory } from './EngineObservationHistory';
import { EngineCalculationStatus } from './EngineCalculationStatus';
import type { EngineCalculationSummary, TuningMeasurementState } from '../../../domain/tuning/types';
import type { EngineObservation } from '../engineObservationIdentity';

const langDir = existsSync(resolve(process.cwd(), 'lang'))
  ? resolve(process.cwd(), 'lang')
  : resolve(process.cwd(), '..', 'lang');
const langState = { code: 'en-us' as 'en-us' | 'zh-tw' | 'ja-jp' };
const loadDict = (code: string) =>
  JSON.parse(readFileSync(resolve(langDir, `${code}.json`), 'utf8')) as Record<string, string>;
const dicts = {
  'en-us': loadDict('en-us'),
  'zh-tw': loadDict('zh-tw'),
  'ja-jp': loadDict('ja-jp'),
};

function createTranslator(code: 'en-us' | 'zh-tw' | 'ja-jp') {
  const dict = dicts[code];
  return (text: string, params?: Record<string, string | number>) => {
    let result = code === 'en-us' ? text : (dict[text] ?? text);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        result = result.replace(`{${key}}`, () => String(value));
      }
    }
    return result;
  };
}

const sessionMock = vi.hoisted(() => ({
  engine: { pendingSave: false },
  engineMeasurement: {
    phase: 'collecting' as const,
    autoFinish: true,
    sampleCount: 120,
    hasReadySnapshot: false,
    ensureStarted: vi.fn(),
    collectMore: vi.fn(),
    finishAdditional: vi.fn(),
    pauseOrResume: vi.fn(),
    restart: vi.fn(),
    captureSnapshot: vi.fn(() => ({ schemaVersion: 'tuning-capture/v1', metadata: { carId: '42' }, samples: [] })),
    complete: vi.fn(),
    state: {
      carId: '42',
      status: 'collecting',
      guidance: 'collecting',
      engineMaxRpm: 7200,
      effectiveRedline: 7050,
      acceptedMs: 2400,
      bins: [],
      powerbandStartRpm: 4500,
      powerbandEndRpm: 6900,
      maxObservedNormalizedSlip: 0.42,
    } as TuningMeasurementState,
    readiness: undefined as {
      acceptedMs: number;
      minimumAcceptedMs: number;
      binCount: number;
      minimumBins: number;
      lowRpmCoverage: boolean;
      highRpmCoverage: boolean;
      cutoffDetected: boolean;
      powerDropoffDetected: boolean;
      guidance: 'collecting';
    } | undefined,
  },
}));

vi.mock('../../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { language: langState.code },
    t: createTranslator(langState.code),
    convertPower: (w: number) => ({ value: w / 745.7, label: 'hp' }),
    convertTorque: (nm: number) => ({ value: nm, label: 'N·m' }),
  }),
}));
vi.mock('../../../hooks/useFileSave', () => ({ useFileSave: () => ({ save: vi.fn(), isSaving: false }) }));
vi.mock('../TuneSessionProvider', () => ({ useTuneSession: () => sessionMock }));
vi.mock('./LiveDynoCurveCanvas', () => ({ LiveDynoCurveCanvas: () => <div data-testid="dyno-canvas" /> }));

const STEP3_KEYS = [
  'Engine data & gearing',
  'Enter the game-reported vehicle power before collecting engine data.',
  'Measured engine limit',
  'Peak power RPM',
  'Peak torque RPM',
  'Collect driving data again',
  'Prepare engine data for gearing',
  'Enter valid weight, front weight percentage and power in Step 1 first.',
  'A usable result is retained. Continue driving to add data, or finish additional collection before calculating.',
  'Collection paused. Resume when you are ready to drive.',
  'Engine limit received',
  'Waiting',
  'Clean acceleration data',
  '{collected} / {required} seconds',
  'Low rev range',
  'High rev range',
  'Collected',
  'Still needed',
  'Rev range coverage',
  '{count} / {required} required sample bands',
  'Additional collection is active. Finish when you have completed another run; the last usable result remains available after returning to the menu.',
  'Maximum observed normalized tire slip',
  'Not a physical slip percentage',
  'Collect more without restarting',
  'Finish additional collection',
  'Resume collection',
  'Pause collection',
  'Restart collection',
  'Saved engine observations',
  'Saved engine observations ({count})',
  'Suspension and tire edits preserve engine observations. Reuse requires confirmation that the powertrain configuration is unchanged.',
  'The engine observation is available in this page but could not be saved to device storage.',
  'Inputs compatible',
  'Review only',
  'The engine, drivetrain and installed powertrain parts are unchanged, including same-PI changes.',
  'Reuse the confirmed engine observation',
  'Observation data',
  'The saved capture is loading or unavailable. Engine history remains readable; reload it or collect a new rolling sweep before calculating.',
  'The saved capture does not meet the loaded-sweep requirements. Review the collection guidance; the original observation is unchanged.',
  'Calculation uses supported moving-sweep bin averages, not instantaneous launch peaks.',
  'Peak power {powerRpm} RPM / Peak torque {torqueRpm} RPM',
] as const;

const extractPlaceholders = (text: string) => [...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();

let host: HTMLDivElement;
let root: Root;

afterEach(async () => {
  if (root) {
    await act(async () => root.unmount());
  }
  host?.remove();
  vi.restoreAllMocks();
});

describe('Step 3 engine data localization', () => {
  it('keeps all 41 Step 3 keys synchronized across en-us, zh-tw, and ja-jp with matching placeholders', () => {
    for (const key of STEP3_KEYS) {
      for (const code of ['en-us', 'zh-tw', 'ja-jp'] as const) {
        const value = dicts[code][key];
        expect(value, `Missing ${code} translation for "${key}"`).toBeTypeOf('string');
        expect(value.trim().length, `Empty ${code} translation for "${key}"`).toBeGreaterThan(0);
        expect(extractPlaceholders(value)).toEqual(extractPlaceholders(key));
      }
      expect(dicts['ja-jp'][key]).not.toBe(key);
    }
    expect(dicts['zh-tw']['A usable result is retained. Continue driving to add data, or finish additional collection before calculating.']).not.toContain('算牌');
    expect(dicts['zh-tw']['Driving data is complete. You can stop the run and calculate when ready.']).not.toContain('算牌');
  });

  it('renders parameterized measurement durations and sample bands without undefined prefixes', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    sessionMock.engineMeasurement.readiness = undefined;
    langState.code = 'zh-tw';
    await act(async () => root.render(<TuningMeasurementStep carId="42" enabled />));
    expect(host.textContent).toContain('有效加速資料: 2.4 / — 秒');
    expect(host.textContent).toContain('轉速區間覆蓋: — / — 個必要取樣區間');

    sessionMock.engineMeasurement.readiness = {
      acceptedMs: 2400,
      minimumAcceptedMs: 6000,
      binCount: 4,
      minimumBins: 8,
      lowRpmCoverage: true,
      highRpmCoverage: false,
      cutoffDetected: false,
      powerDropoffDetected: false,
      guidance: 'collecting',
    };
    langState.code = 'ja-jp';
    await act(async () => root.render(<TuningMeasurementStep carId="42" enabled />));
    expect(host.textContent).toContain('ギア比計算用のエンジンデータを準備');
    expect(host.textContent).toContain('有効な加速データ: 2.4 / 6 秒');
    expect(host.textContent).toContain('回転域カバレッジ: 4 / 8 必要サンプル帯');
    expect(host.textContent).toContain('取得済み');
    expect(host.textContent).toContain('未取得');
  });

  it('localizes observation history summary count, select aria-label, and date locale', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    const localeSpy = vi.spyOn(Date.prototype, 'toLocaleString').mockReturnValue('2026/12/07 03:00');
    const entries: EngineObservation[] = [
      {
        schema: 'engine-observation/v1',
        id: 'obs-1',
        carId: '42',
        capturedAt: 1_765_076_400_000,
        dependencyKey: '["42"]',
        source: 'measured',
        data: { carId: '42', status: 'ready', guidance: 'ready', engineMaxRpm: 7200, acceptedMs: 6000, bins: [] },
      },
      {
        schema: 'engine-observation/v1',
        id: 'obs-2',
        carId: '42',
        capturedAt: 1_765_076_000_000,
        dependencyKey: '["42-old"]',
        source: 'measured',
        data: { carId: '42', status: 'ready', guidance: 'ready', engineMaxRpm: 7000, acceptedMs: 6000, bins: [] },
      },
    ];

    langState.code = 'ja-jp';
    await act(async () =>
      root.render(
        <EngineObservationHistory
          entries={entries}
          compatibleIds={['obs-1']}
          reuse={vi.fn()}
          storageError={false}
        />,
      ),
    );
    expect(host.querySelector('summary')?.textContent).toBe('保存済みエンジン観測（2）');
    expect(host.querySelector('select')?.getAttribute('aria-label')).toBe('保存済みエンジン観測');
    expect(localeSpy).toHaveBeenCalledWith('ja-jp');
    const optionTexts = [...host.querySelectorAll('option')].map(o => o.textContent);
    expect(optionTexts[0]).toContain('入力互換');
    expect(optionTexts[1]).toContain('閲覧専用');
  });

  it('localizes EngineCalculationStatus peak RPM summary and capture states across locales', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    const readySummary: EngineCalculationSummary = {
      analysisVersion: 'engine-loaded-sweep/v4',
      observationId: 'obs-1',
      status: 'ready',
      reason: 'ready',
      acceptedMs: 6500,
      peakPower: { rpm: 6000, value: 386000 },
      peakTorque: { rpm: 4500, value: 465 },
    };

    for (const [code, expected] of [
      ['en-us', 'Peak power 6000 RPM / Peak torque 4500 RPM'],
      ['zh-tw', '峰值馬力 6000 RPM／峰值扭力 4500 RPM'],
      ['ja-jp', '最高出力 6000 RPM / 最大トルク 4500 RPM'],
    ] as const) {
      const t = createTranslator(code);
      await act(async () =>
        root.render(<EngineCalculationStatus calculation={readySummary} gearing={null} hasObservation t={t} />),
      );
      expect(host.textContent).toContain(expected);
    }

    const jaT = createTranslator('ja-jp');
    await act(async () =>
      root.render(
        <EngineCalculationStatus
          calculation={{ ...readySummary, status: 'unavailable', reason: 'capture-unavailable' }}
          gearing={null}
          hasObservation
          t={jaT}
        />,
      ),
    );
    expect(host.textContent).toContain('保存済みキャプチャを読み込み中、または利用できません。');
  });
});
