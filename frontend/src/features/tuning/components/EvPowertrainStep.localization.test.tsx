// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EvPowertrainStep } from './EvPowertrainStep';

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

const evState = vi.hoisted(() => ({
  setup: {
    finalDrive: 4.03,
    gearRatios: [3.15, null],
    gearAdjustable: [true, false],
    finalDriveAdjustable: true,
    allForwardGearsConfirmed: true,
  },
  metadata: {
    evidenceId: 'ev-saved-1',
    carId: '3445',
    identity: { ordinal: 3445, performanceIndex: 795, carClass: 4 },
    setup: { finalDrive: 4.03, gearRatios: [3.15, null] },
    powertrain: null,
  },
}));

vi.mock('../../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { language: langState.code },
    t: createTranslator(langState.code),
  }),
}));

vi.mock('../../../context/CarParamsContext', () => ({
  useCarParams: () => ({
    carId: '3445',
    carParams: { drivetrain: 'AWD', maxHp: 751, maxTorque: 1050, isElectric: true, evGearbox: evState.setup },
    setCarParams: vi.fn(),
    saveCarParams: vi.fn(),
    selectionSource: 'live',
  }),
}));

vi.mock('../../../hooks/useTelemetry', () => ({
  useTelemetry: () => ({
    isConnected: true,
    data: { CarOrdinal: 3445, CarPerformanceIndex: 795, CarClass: 4 },
  }),
}));

vi.mock('../../../hooks/useFileSave', () => ({
  useFileSave: () => ({ save: vi.fn(), isSaving: false }),
}));

vi.mock('../../../services/backend', () => ({
  backendFetch: vi.fn(async (path: string) => {
    if (path.startsWith('/api/tuning/ev-evidence?')) {
      return { ok: true, json: async () => [evState.metadata] } as Response;
    }
    if (path.startsWith('/api/tuning/ev-evidence/')) {
      return { ok: true, json: async () => ({ metadata: evState.metadata }) } as Response;
    }
    if (path === '/api/tuning/ev-profile') {
      return { ok: true, json: async () => ({ ready: true }) } as Response;
    }
    return { ok: true, json: async () => ({ evidenceStatus: 'unverified-preview', result: null }) } as Response;
  }),
}));

vi.mock('../TuneSessionProvider', () => ({
  useTuneSession: () => ({
    identity: { carId: '3445' },
    profile: { drivetrain: 'AWD', maxHp: 751, maxTorque: 1050, isElectric: true, evGearbox: evState.setup },
    evMeasurement: {
      key: 'ev-key-1',
      phase: 'complete' as const,
      pendingSamples: 0,
      sampleCount: 1200,
      readyGears: [1],
      diagnostics: [{ gear: 2, reasons: ['EV needs more continuous output data'] }],
      warnings: ['EV raw frames are missing required channels'],
      state: {
        status: 'collecting',
        gears: [{ gear: 1, acceptedMs: 4200, lowestRpm: 1800, highestRpm: 16200, zeroOutputSamples: 2 }],
      },
      result: {
        model: 'ev-foundation/v1',
        basis: 'measured-baseline',
        finalDrive: 4.03,
        gears: [3.15, null],
        adjustability: { finalDrive: true, gears: [true, false] },
        envelopes: [
          {
            gear: 1,
            lowestRpm: 1800,
            highestRpm: 16200,
            powerBandStartRpm: 4500,
            powerBandEndRpm: 12500,
            peakPowerKw: 560.0,
            boundRpm: 16200,
            boundKind: 'observed-cut',
            baselineRpmPerKmh: 72.0,
            boundSpeedKmh: 225.0,
          },
        ],
      },
      calculate: vi.fn(),
      restart: vi.fn(),
      pauseOrResume: vi.fn(),
      selectEvidence: vi.fn(),
      clearEvidence: vi.fn(),
      snapshot: vi.fn(() => ({})),
    },
  }),
}));

const EV_STEP_KEYS = [
  'Current EV gearbox in game',
  'List every forward gear. Leave a ratio blank if the game does not show it. Controls are locked unless you explicitly confirm they are adjustable. Changing this setup invalidates the scan.',
  'Measured final drive',
  'Unknown / not shown',
  'Final drive is adjustable in game',
  'Gear {gear} · Ratio if shown',
  'Gear {gear} · Ratio adjustable in game',
  'Add forward gear',
  'Remove last gear',
  'All forward gears and their adjustability match the current game setup.',
  'Saved EV evidence',
  'Select or import raw EV evidence. Independently confirm the current vehicle and gearbox; imported metadata does not change current settings.',
  'EV capture',
  'Select saved EV evidence',
  'Refresh EV evidence',
  'Import raw EV JSON',
  'Captured configuration',
  'Current live configuration',
  'Current PI',
  'Current Class',
  'Class',
  'I independently verified that the current vehicle, installed build, powertrain and gearbox match this capture.',
  'Use confirmed EV evidence',
  'Loading EV raw evidence…',
  'EV measurement & gearing',
  'Foundation model',
  'EV setup could not be saved. Try again.',
  'EV calculation is unavailable or the captured evidence did not qualify. Try again.',
  'The vehicle, build or driving session changed. Restart EV collection.',
  'Tuning calculation is unavailable. Retrying…',
  'Calculating tuning results…',
  'Confirm the current EV gearbox before recording.',
  'EV collection is active. You can switch to the game now.',
  'EV calculation is ready.',
  'Pause collection after all gear runs, then calculate the EV baseline.',
  'Collected frames: {count} / {max} · {phase}',
  'idle',
  'collecting',
  'paused',
  'complete',
  'invalidated',
  'Gear',
  'Clean acceleration data',
  'RPM',
  'Zero-output samples',
  'Measurement status',
  'Collected',
  'Still needed',
  'Export EV data',
  'Candidate final drive',
  'Calculate EV model',
  'Measured EV baseline',
  'EV ratio preview',
  'Final Drive',
  'Gear Ratios',
  'RPM boundary',
  'Observed output interruption',
  'Measured range only',
  'Boundary speed',
  'Boundary speed is a kinematic estimate, not a predicted top speed. Road load, traction and shift losses are not identified. Power bands use 95% of the observed peak; they are not shift targets.',
];

let root: Root | null = null;
const host = document.createElement('div');

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
    root = null;
  }
  host.innerHTML = '';
});

describe('EvPowertrainStep localization', () => {
  it('covers all EV powertrain, gearbox, and evidence keys symmetrically across en-us, zh-tw, and ja-jp', () => {
    for (const key of EV_STEP_KEYS) {
      for (const locale of ['en-us', 'zh-tw', 'ja-jp'] as const) {
        expect(dicts[locale][key], `${locale} missing "${key}"`).toBeTruthy();
      }
    }
    for (const locale of ['zh-tw', 'ja-jp'] as const) {
      expect(dicts[locale]['Gear {gear} · Ratio if shown']).toContain('{gear}');
      expect(dicts[locale]['Gear {gear} · Ratio adjustable in game']).toContain('{gear}');
      expect(dicts[locale]['Collected frames: {count} / {max} · {phase}']).toContain('{count}');
      expect(dicts[locale]['Collected frames: {count} / {max} · {phase}']).toContain('{max}');
      expect(dicts[locale]['Collected frames: {count} / {max} · {phase}']).toContain('{phase}');
    }
    expect(dicts['ja-jp']['Final Drive']).toBe('ファイナルドライブ');
  });

  it('renders localized EV setup, evidence class, status phase, and result labels across en-us, zh-tw, and ja-jp', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    for (const locale of ['en-us', 'zh-tw', 'ja-jp'] as const) {
      langState.code = locale;
      const t = createTranslator(locale);
      root = createRoot(host);
      await act(async () => {
        root!.render(<EvPowertrainStep enabled />);
      });

      const section = host.querySelector('section[aria-label]');
      expect(section?.getAttribute('aria-label')).toBe(t('EV measurement & gearing'));
      expect(host.textContent).toContain(t('Gear {gear} · Ratio if shown', { gear: 1 }));
      expect(host.textContent).toContain(t('Gear {gear} · Ratio adjustable in game', { gear: 1 }));
      expect(host.textContent).toContain(
        t('Collected frames: {count} / {max} · {phase}', { count: 1200, max: 30000, phase: t('complete') }),
      );
      expect(host.textContent).toContain(`${t('Final Drive')}: 4.03`);
      expect(host.textContent).toContain(`${t('Gear Ratios')}: 3.15 / ${t('Unknown / not shown')}`);
      expect(host.textContent).toContain(t('Observed output interruption'));
      expect(host.textContent).toContain(`PI 795 / ${t('Class')} 4`);

      await act(async () => root?.unmount());
      root = null;
    }
  });
});
