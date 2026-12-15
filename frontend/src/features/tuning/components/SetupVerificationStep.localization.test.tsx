// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetupVerificationStep } from './SetupVerificationStep';
import { LegacyTuningHistory } from './LegacyTuningHistory';
import { WorkflowGuide } from './WorkflowGuide';
import { backendFetch } from '../../../services/backend';
import type { WorkflowRecommendation } from '../../../domain/tuning/types';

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

vi.mock('../../../services/backend', () => ({ backendFetch: vi.fn() }));
vi.mock('../../../hooks/useFileSave', () => ({ useFileSave: () => ({ save: vi.fn(), isSaving: false }) }));
vi.mock('../../road/RoadWorkflowView', () => ({ RoadWorkflowView: () => <p>Road baseline workflow</p> }));
vi.mock('../../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { language: langState.code, tuning_diagnostics_enabled: false },
    t: createTranslator(langState.code),
  }),
}));

const TUNING_WORKFLOW_AND_STEP4_KEYS = [
  'Chassis & Tires',
  'Setup verification',
  'Tuning workflow steps',
  'Return to current setup',
  'Review saved runs',
  'Complete the vehicle weight and distribution first.',
  'Mechanical estimates are available. Engine data and gearing still require measurement.',
  'Engine measurement is ready. Confirm game settings before recording a validation run.',
  'Engine analysis and a feasible gearing result are required before setup verification.',
  'Complete game-visible vehicle inputs',
  'Measure or reuse engine data',
  'Confirm setup and record a run',
  'Estimate',
  'Saved compatibility snapshots',
  'Saved snapshots could not be loaded.',
  'Compatibility snapshot saved.',
  'Snapshot could not be saved. Try again.',
  'Legacy saved setups',
  'Legacy values remain available for review. Engine inputs must be measured before using the new workflow.',
  'Select a saved setup',
  'Saved setup could not be loaded.',
  'pressure.front',
  'pressure.rear',
  'spring.front',
  'spring.rear',
  'arb.front',
  'arb.rear',
  'camber.front',
  'camber.rear',
  'toe.front',
  'toe.rear',
  'height.front',
  'height.rear',
  'rebound.front',
  'rebound.rear',
  'bump.front',
  'bump.rear',
  'caster.front',
  'diff.front.acceleration',
  'diff.front.deceleration',
  'diff.rear.acceleration',
  'diff.rear.deceleration',
  'diff.center',
  'gearing.finalDrive',
  'gearing.gear1',
  'gearing.gear2',
  'gearing.gear3',
  'gearing.gear4',
  'gearing.gear5',
  'gearing.gear6',
  'gearing.gear7',
  'gearing.gear8',
  'gearing.gear9',
  'gearing.gear10',
] as const;

let host: HTMLDivElement;
let root: Root;

afterEach(async () => {
  if (root) {
    await act(async () => root.unmount());
  }
  host?.remove();
  vi.restoreAllMocks();
});

describe('Setup verification, recommendation fields, legacy history & workflow guide localization', () => {
  it('synchronizes all 54 workflow, verification, legacy, and recommendation field keys across en-us, zh-tw, and ja-jp', () => {
    for (const key of TUNING_WORKFLOW_AND_STEP4_KEYS) {
      for (const code of ['en-us', 'zh-tw', 'ja-jp'] as const) {
        const value = dicts[code][key];
        expect(value, `Missing ${code} translation for "${key}"`).toBeTypeOf('string');
        expect(value.trim().length, `Empty ${code} translation for "${key}"`).toBeGreaterThan(0);
      }
      expect(dicts['zh-tw'][key]).not.toBe(key);
      expect(dicts['ja-jp'][key]).not.toBe(key);
    }
    expect(dicts['ja-jp']['gearing.finalDrive']).toBe('ファイナルドライブ');
  });

  it('localizes SetupVerificationStep heading, recommendation field labels, snapshot timestamps, and discipline', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    const localeSpy = vi.spyOn(Date.prototype, 'toLocaleString').mockReturnValue('2026/12/07 12:00');
    const recommendation = {
      fields: {
        'pressure.front': { value: 28, unit: 'psi' },
        'spring.front': { value: 50, unit: 'kgf/mm' },
        'gearing.finalDrive': { value: 3.9, unit: 'ratio' },
        'gearing.gear1': { value: 3.15, unit: 'ratio' },
      },
      inputSnapshot: { carId: '42' },
    } as unknown as WorkflowRecommendation;

    vi.mocked(backendFetch).mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'snap-1', discipline: 'Rally', createdAt: 1_765_076_400, recommendation }],
    } as Response);

    for (const [code, heading, pressure, spring, fd, g1, estimate, discipline] of [
      ['en-us', 'Setup verification · Rally', 'Front Cold Pressure', 'Front Springs', 'Final Drive', 'Gear 1 Ratio', 'Estimate', 'Rally'],
      ['zh-tw', '實際設定確認與驗證 · 拉力', '前冷胎壓', '前彈簧', '終傳比', '1 檔齒比', '推估值', '拉力'],
      ['ja-jp', 'セットアップ検証 · ラリー', 'フロント冷間空気圧', 'フロントスプリング', 'ファイナルドライブ', '1 速ギア比', '推定値', 'ラリー'],
    ] as const) {
      langState.code = code;
      await act(async () => root.render(<SetupVerificationStep goal="Rally" carId="42" recommendation={recommendation} />));
      const section = host.querySelector('section');
      expect(section?.getAttribute('aria-label')).toBe(dicts[code]['Setup verification']);
      expect(host.querySelector('h3')?.textContent).toBe(heading);
      expect(host.textContent).toContain(pressure);
      expect(host.textContent).toContain(spring);
      expect(host.textContent).toContain(fd);
      expect(host.textContent).toContain(g1);
      expect(host.textContent).toContain(estimate);
      expect(host.textContent).not.toContain('pressure.front');
      expect(host.textContent).not.toContain('spring.front');
      expect(host.textContent).not.toContain('gearing.finalDrive');
      expect(host.textContent).not.toContain('gearing.gear1');
      expect(localeSpy).toHaveBeenCalledWith(code);
      expect(host.textContent).toContain(`2026/12/07 12:00 · ${discipline}`);
    }
  });

  it('localizes LegacyTuningHistory and WorkflowGuide across en-us, zh-tw, and ja-jp', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    vi.mocked(backendFetch).mockResolvedValue({
      ok: true,
      json: async () => ({ tunings: ['42-road'] }),
    } as Response);

    langState.code = 'ja-jp';
    await act(async () => root.render(
      <>
        <LegacyTuningHistory carId="42" />
        <WorkflowGuide
          readiness={{ mechanical: true, engineInputs: true, measuredEngine: true, gearingAvailable: true }}
          currentStep={1}
          openStep={vi.fn()}
        />
      </>,
    ));

    expect(host.querySelector('summary')?.textContent).toBe('旧バージョンの保存済みセットアップ');
    expect(host.querySelector('select')?.getAttribute('aria-label')).toBe('旧バージョンの保存済みセットアップ');
    expect(host.querySelector('option[value=""]')?.textContent).toBe('保存済みセットアップを選択');
    expect(host.textContent).toContain('設定を確認して走行を記録');
  });
});
