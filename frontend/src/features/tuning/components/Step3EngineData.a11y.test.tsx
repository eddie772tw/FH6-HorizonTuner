// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TuningMeasurementStep } from './TuningMeasurementStep';
import { EngineObservationHistory } from './EngineObservationHistory';
import type { EngineObservation, TuningMeasurementState } from '../../../domain/tuning/types';

const state = vi.hoisted(() => ({ isSaving: false, pendingSave: false, phase: 'collecting' as 'collecting' | 'complete', sampleCount: 0 }));
vi.mock('../../../context/SettingsContext', () => ({ useSettings: () => ({ t: (k: string) => k, settings: { language: 'en-us' } }) }));
vi.mock('../../../hooks/useFileSave', () => ({ useFileSave: () => ({ save: vi.fn(), isSaving: state.isSaving }) }));
vi.mock('./LiveDynoCurveCanvas', () => ({ LiveDynoCurveCanvas: () => <div data-testid="dyno" /> }));
vi.mock('../TuneSessionProvider', () => ({
  useTuneSession: () => ({
    engine: { pendingSave: state.pendingSave },
    engineMeasurement: {
      phase: state.phase, autoFinish: true, sampleCount: state.sampleCount, hasReadySnapshot: false,
      ensureStarted: vi.fn(), collectMore: vi.fn(), finishAdditional: vi.fn(), pauseOrResume: vi.fn(),
      restart: vi.fn(), captureSnapshot: vi.fn(() => ({})), complete: vi.fn(),
      state: { carId: '42', status: state.phase === 'complete' ? 'ready' : 'collecting', guidance: state.phase === 'complete' ? 'ready' : 'collecting', engineMaxRpm: 7200, acceptedMs: 1000, bins: [] } as TuningMeasurementState,
    },
  }),
}));

let host: HTMLDivElement, root: Root;
const btn = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label)!;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  state.isSaving = false; state.pendingSave = false; state.phase = 'collecting'; state.sampleCount = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('exposes landmark labels, disabled reasons, and loading spinners in TuningMeasurementStep', async () => {
  await act(async () => root.render(<TuningMeasurementStep carId="42" enabled />));
  const section = host.querySelector('section')!;
  expect(document.getElementById(section.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('Prepare engine data for gearing');
  const saveBtn = btn('Save engine data & calculate'), exportBtn = btn('Export collected frames');
  expect([saveBtn.disabled, saveBtn.style.pointerEvents, saveBtn.parentElement?.style.cursor]).toEqual([true, 'none', 'not-allowed']);
  expect(saveBtn.parentElement?.getAttribute('title')).toContain('accelerating');
  expect(document.getElementById(saveBtn.getAttribute('aria-describedby') ?? '')?.getAttribute('role')).toBe('status');
  expect(exportBtn.parentElement?.getAttribute('title')).toBe('No capture data available to download');
  state.phase = 'complete'; state.sampleCount = 24; state.pendingSave = true; state.isSaving = true;
  await act(async () => root.render(<TuningMeasurementStep carId="42" enabled />));
  const savingBtn = btn('Saving engine data…');
  expect([savingBtn.getAttribute('aria-busy'), Boolean(savingBtn.querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['true', true]);
  expect([btn('Export collected frames').getAttribute('aria-busy'), Boolean(btn('Export collected frames').querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['true', true]);
});

it('hardens checkbox skin, disabled reuse hints, spinners, and scrollable region in EngineObservationHistory', async () => {
  const obs = (id: string): EngineObservation => ({
    schema: 'engine-observation/v1', id, carId: '42', capturedAt: 1_765_076_400_000,
    dependencyKey: '["42"]', source: 'measured', data: { carId: '42', status: 'ready', guidance: 'ready', engineMaxRpm: 7200, acceptedMs: 6000, bins: [] },
  });
  await act(async () => root.render(<EngineObservationHistory entries={[obs('a'), obs('b')]} compatibleIds={['b']} reuse={vi.fn()} storageError busy={false} />));
  const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect([checkbox.classList.contains('form-check-input'), checkbox.closest('label')?.style.cursor]).toEqual([true, 'pointer']);
  expect(host.querySelector('[role="status"]')?.classList.contains('text-warning-emphasis')).toBe(true);
  const reuseBtn = btn('Reuse the confirmed engine observation');
  expect([reuseBtn.disabled, reuseBtn.parentElement?.style.cursor, reuseBtn.style.pointerEvents]).toEqual([true, 'not-allowed', 'none']);
  expect(reuseBtn.parentElement?.getAttribute('title')).toContain('confirmation');
  const pre = host.querySelector('pre')!;
  expect([pre.getAttribute('tabindex'), pre.getAttribute('role'), pre.getAttribute('aria-label')]).toEqual(['0', 'region', 'Observation data']);
  await act(async () => checkbox.click());
  expect(reuseBtn.disabled).toBe(false);
  state.isSaving = true;
  await act(async () => root.render(<EngineObservationHistory entries={[obs('a'), obs('b')]} compatibleIds={['a']} reuse={vi.fn()} storageError={false} busy />));
  expect([btn('Reuse the confirmed engine observation').getAttribute('aria-busy'), Boolean(btn('Reuse the confirmed engine observation').querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['true', true]);
  expect(btn('Export recorded frames').getAttribute('aria-busy')).toBe('true');
});
