// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CarParams } from '../../context/CarParamsContext';
import { SettingsProvider } from '../../context/SettingsContext';
import { ToastProvider } from '../../context/ToastContext';
import { backendFetch } from '../../services/backend';
import CompanionTuning from './CompanionTuning';
import type { CompanionIntent, CompanionState } from './companionProtocol';
import type { TuningMeasurementState } from '../../domain/tuning/types';
import { guidanceText } from '../tuning/measurementGuidance';

vi.mock('../../services/backend', () => ({ backendFetch: vi.fn() }));

const languages = ['en-us', 'ja-jp', 'zh-tw'];
const dictionaries: Record<string, Record<string, string>> = Object.fromEntries(languages.map(language => [
  language, JSON.parse(readFileSync(new URL('../../../../lang/' + language + '.json', import.meta.url), 'utf8')),
]));
function snapshot(): CompanionState {
  return {
    hostOnline: true, revision: 1, commands: [], snapshot: {
      carId: '42', carName: 'Synthetic localization fixture', profileKey: 'synthetic-only',
      profile: { weight: 1200, weight_distribution: 50, maxHp: 250 } as CarParams,
      workflow: { step: 1, goal: 'Road', season: 'Summer' },
      results: { chassis: null, alignment: null, gearing: null },
      engine: { phase: 'idle', sampleCount: 0, state: null },
      readiness: { mechanical: true, engineInputs: true, measuredEngine: false, gearingAvailable: false },
      calculationStatus: 'ready',
    },
  };
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(backendFetch).mockReset();
  host = document.createElement('div'); document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it.each(languages)('renders readable Companion labels with the actual SettingsProvider in %s and preserves commands', async language => {
  const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  vi.mocked(backendFetch).mockImplementation(async path => {
    if (path === '/api/languages') return response(languages.map(code => ({ code, name: code })));
    if (path === '/api/settings') return response({ language });
    if (path.startsWith('/api/languages/')) return response(dictionaries[path.slice('/api/languages/'.length)]);
    throw new Error('Unexpected request: ' + path);
  });
  const onCommand = vi.fn(async (_command: CompanionIntent) => true);
  const render = async (state: CompanionState | null, disabled = false) => act(async () => root.render(
    <ToastProvider><SettingsProvider><CompanionTuning state={state} disabled={disabled} onCommand={onCommand} /></SettingsProvider></ToastProvider>,
  ));
  const label = (key: string) => dictionaries[language][key];
  await render(null);
  expect(host.querySelector('h2')!.textContent).toBe(label('companion.waiting_title'));
  expect(host.textContent).toContain(label('companion.waiting_desc'));

  const state = snapshot();
  state.snapshot!.results.chassisDiagnostics = { modelVersion: 'rust/chassis-load-baseline/v1', available: false,
    reasons: ['aero-balance-required'], aero: { source: 'unavailable', front: null, rear: null, reason: 'aero-balance-required' }, axles: [] };
  await render(state);
  expect(host.textContent).toContain(label('aero-balance-required'));
  expect(host.textContent).not.toContain('companion.');
  expect([...host.querySelectorAll('nav button')].map(button => button.textContent)).toEqual(
    ['Setup', 'Chassis', 'Alignment', 'Engine', 'Gearing'].map(section => label('companion.sections.' + section)),
  );
  expect(host.querySelector('nav')!.getAttribute('aria-label')).toBe(label('companion.tuning_sections'));
  const select = host.querySelectorAll<HTMLSelectElement>('.companion-workflow-controls select');
  expect(select[0].selectedOptions[0].textContent).toBe(label('companion.Road'));
  expect(select[1].selectedOptions[0].textContent).toBe(label('companion.Summer'));
  expect(host.textContent).toContain(label('companion.weight'));
  expect(host.textContent).toContain(label('companion.apply_hint'));
  expect(host.querySelector('[role="status"]')!.textContent).toBe(label('companion.measurement_missing'));
  for (const status of ['pending', 'error'] as const) {
    state.snapshot!.calculationStatus = status;
    await render(state);
    expect(host.querySelector('[role="status"]')!.textContent).toBe(label('companion.readiness_' + status));
  }
  state.snapshot!.calculationStatus = 'ready';
  await render(state, true);
  expect([...host.querySelectorAll<HTMLSelectElement>('.companion-workflow-controls select')].every(element => element.disabled)).toBe(true);
  expect(host.querySelector<HTMLInputElement>('.companion-profile-body input')!.disabled).toBe(true);
  expect(onCommand).not.toHaveBeenCalled();
  await render(state);
  for (const [index, value] of [[0, 'Rally'], [1, 'Winter']] as const) {
    await act(async () => {
      select[index].value = value;
      select[index].dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  expect(onCommand.mock.calls.map(call => call[0])).toEqual([
    { kind: 'workflow', goal: 'Rally' }, { kind: 'workflow', season: 'Winter' },
  ]);
  const weight = host.querySelector<HTMLInputElement>('.companion-profile-body input')!;
  const editWeight = async () => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weight, '1300');
    weight.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await editWeight();
  expect(host.textContent).toContain(label('companion.unsaved_draft'));
  const apply = host.querySelector<HTMLButtonElement>('.companion-profile-body button.btn-primary')!;
  expect(apply.disabled).toBe(false);
  await act(async () => apply.click());
  expect(onCommand).toHaveBeenLastCalledWith({ kind: 'profile', patch: { weight: 1300 } });
  await editWeight();
  state.snapshot!.carId = '43';
  await render(state);
  expect(apply.disabled).toBe(true);
  expect(host.textContent).toContain(label('companion.pc_vehicle_params_changed'));
  await act(async () => apply.click());
  expect(onCommand).toHaveBeenCalledTimes(3);
  if (language === 'en-us') {
    expect(vi.mocked(backendFetch).mock.calls.some(([path]) => path === '/api/languages/en-us')).toBe(false);
  }
});

it.each(languages)('localizes Companion results, measurement guidance, select options, and draft validation in %s', async language => {
  const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  vi.mocked(backendFetch).mockImplementation(async path => {
    if (path === '/api/languages') return response(languages.map(code => ({ code, name: code })));
    if (path === '/api/settings') return response({ language });
    if (path.startsWith('/api/languages/')) return response(dictionaries[path.slice('/api/languages/'.length)]);
    throw new Error('Unexpected request: ' + path);
  });
  const onCommand = vi.fn(async (_command: CompanionIntent) => true);
  const label = (key: string) => dictionaries[language][key];
  const state = snapshot();
  state.snapshot!.profile = {
    weight: 1200, weight_distribution: 52, drivetrain: 'AWD', induction: 'NA', maxHp: 320,
  } as CarParams;
  state.snapshot!.engine = {
    phase: 'collecting',
    sampleCount: 18,
    state: {
      carId: '42', status: 'collecting', guidance: 'input-not-wide-open', acceptedMs: 1400, bins: [],
      observedPeakPower: { value: 240000, rpm: 7200 }, observedPeakTorque: { value: 360, rpm: 4800 },
    } as TuningMeasurementState,
  };
  state.snapshot!.results = {
    chassis: {
      arb: { front: 22.5, rear: 18.0 },
      springs: { front: 112.4, rear: 96.8, heightF: 12.5, heightR: 13.0 },
      damping: { reboundF: 9.2, reboundR: 8.1, bumpF: 5.4, bumpR: 4.8 },
      diff: { accelF: 35, decelF: 10, accelR: 65, decelR: 20, centerRear: 70 },
    },
    alignment: {
      pcF: 30.5, pcR: 30.0, targetPhot: 33.5, seasonBias: 0,
      camber: { front: -1.6, rear: -1.1 }, toe: { front: '0.0', rear: '-0.1' }, caster: 5.8, hwF: 0, hwR: 0,
    },
    gearing: { finalDrive: 3.72, gears: [3.2, 2.1, 1.55, 1.21] },
  };
  state.snapshot!.readiness = { mechanical: true, engineInputs: true, measuredEngine: true, gearingAvailable: true };

  const render = async (next: CompanionState) => act(async () => root.render(
    <ToastProvider><SettingsProvider><CompanionTuning state={next} disabled={false} onCommand={onCommand} /></SettingsProvider></ToastProvider>,
  ));
  await render(state);

  const chassis = host.querySelector('#companion-chassis')!;
  expect(chassis.textContent).toContain(label('Front spring'));
  expect(chassis.textContent).toContain(label('Diff accel F/R'));
  expect(chassis.textContent).toContain(label('AWD center rear'));

  const alignment = host.querySelector('#companion-alignment')!;
  expect(alignment.querySelector('h3')!.textContent).toBe(label('Alignment'));
  expect(alignment.textContent).toContain(label('Cold pressure F/R'));
  expect(alignment.textContent).toContain(label('Target hot pressure'));
  if (language === 'ja-jp') {
    expect(alignment.querySelector('h3')!.textContent).toBe('アライメント');
    expect(alignment.textContent).not.toContain('ターゲティング設定');
  }

  const engine = host.querySelector('#companion-engine')!;
  expect(engine.textContent).toContain(label('Engine measurement'));
  expect(engine.textContent).toContain(label('Collecting'));
  expect(engine.textContent).toContain(label(guidanceText['input-not-wide-open']));
  expect(engine.textContent).toContain(label('Pause / resume'));
  expect(engine.textContent).not.toContain('input-not-wide-open');
  expect(engine.textContent).not.toContain('collecting');

  const gearing = host.querySelector('#companion-gearing')!;
  expect(gearing.textContent).toContain(label('Final drive'));
  expect(gearing.textContent).toContain(label('Gear {index}').replace('{index}', '1'));
  expect(gearing.textContent).toContain(label('ratio'));

  state.snapshot!.readiness.gearingAvailable = false;
  state.snapshot!.results.gearing = null;
  await render(state);
  expect(gearing.textContent).toBe(
    label('Gearing') + label('Complete a valid engine measurement to calculate gear ratios. Current phase: {measurementPhase}.')
      .replace('{measurementPhase}', label('Collecting')),
  );

  const selects = host.querySelectorAll<HTMLSelectElement>('.companion-profile-body select');
  const inductionSelect = selects[1];
  expect(Array.from(inductionSelect.options).map(o => o.textContent)).toEqual([
    label('Naturally Aspirated (NA)'), label('Supercharger'), label('Single Turbo'), label('Twin Turbo'),
  ]);
  await act(async () => {
    inductionSelect.value = 'TwinTurbo';
    inductionSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const apply = host.querySelector<HTMLButtonElement>('.companion-profile-body button.btn-primary')!;
  await act(async () => apply.click());
  expect(onCommand).toHaveBeenLastCalledWith({ kind: 'profile', patch: { induction: 'TwinTurbo' } });

  const weight = host.querySelector<HTMLInputElement>('.companion-profile-body input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weight, '');
    weight.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => apply.click());
  const alert = host.querySelector('[role="alert"]')!;
  expect(alert.textContent).toBe(
    label('{field} cannot be blank. Enter a value or discard the draft.').replace('{field}', label('companion.weight')),
  );
  expect(alert.textContent).not.toContain('{field}');
  expect(alert.textContent).not.toMatch(/^weight\b/);
  expect(onCommand).toHaveBeenCalledTimes(1);
});

it('covers all measurement guidance strings across en-us, zh-tw, and ja-jp', () => {
  for (const text of Object.values(guidanceText)) {
    for (const language of languages) {
      expect(dictionaries[language][text]).toBeTruthy();
      if (language !== 'en-us') expect(dictionaries[language][text]).not.toBe(text);
    }
  }
});
