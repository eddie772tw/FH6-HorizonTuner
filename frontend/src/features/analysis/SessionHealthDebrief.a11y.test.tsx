// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as SettingsContextModule from '../../context/SettingsContext';
import AnalysisSessionVisuals from './AnalysisSessionVisuals';
import SessionHealthDebrief from './SessionHealthDebrief';
import type { SessionDebriefData } from './sessionDebriefMath';

vi.mock('./TrackMapCanvas', () => ({ default: () => <div data-testid="track-map" /> }));
vi.mock('./LapDeltaCanvas', () => ({ default: () => <div data-testid="lap-delta" /> }));

const sample: SessionDebriefData = {
  total_samples: 1200, valid_laps: 3,
  tire_thermals: { fl_avg: 85.4, fr_avg: 87.2, rl_avg: 81.0, rr_avg: 82.1, status: 'Optimal' },
  suspension: { peak_travel_pct: 94.5, bottom_out_count: 2, status: 'Occasional Bottoming' },
  handling_balance: { understeer_pct: 80, oversteer_pct: 40, tendency: 'Understeer Biased' },
};

describe('SessionHealthDebrief & AnalysisSessionVisuals a11y', () => {
  let host: HTMLDivElement;
  let root: Root;
  const render = (node: ReactNode) => act(async () => { root.render(node); });

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.spyOn(SettingsContextModule, 'useSettings').mockReturnValue({ t: (s: string) => s } as ReturnType<typeof SettingsContextModule.useSettings>);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

  it('exposes card landmarks, dl/dt/dd pairs, contrast classes, clamped bars, and loading semantics', async () => {
    await render(<SessionHealthDebrief debrief={sample} />);
    const sections = Array.from(host.querySelectorAll('section[aria-labelledby]'));
    expect(sections).toHaveLength(4);
    for (const s of sections) {
      const heading = host.querySelector(`#${CSS.escape(s.getAttribute('aria-labelledby')!)}`);
      expect([heading?.getAttribute('role'), heading?.getAttribute('aria-level')]).toEqual(['heading', '3']);
    }
    expect([host.querySelectorAll('dl').length, host.querySelectorAll('dt').length, host.querySelectorAll('dd').length]).toEqual([3, 8, 8]);
    expect([host.querySelectorAll('dd.text-primary-emphasis').length, host.querySelector('[style*="--primary"]')]).toEqual([2, null]);
    expect(host.querySelector('dd.text-danger-emphasis')?.textContent).toBe('2');
    const barFills = Array.from(host.querySelectorAll<HTMLDivElement>('[aria-hidden="true"] > div'));
    expect(barFills.map((d) => parseFloat(d.style.width).toFixed(2))).toEqual(['66.67', '33.33']);
    expect(barFills.every((d) => !d.style.transition)).toBe(true);
    expect(Array.from(host.querySelectorAll<HTMLElement>('span[aria-hidden="true"]')).filter((e) => e.style.borderRadius === '50%')).toHaveLength(2);
    await render(<SessionHealthDebrief debrief={{ ...sample, suspension: { ...sample.suspension, bottom_out_count: 0 } }} />);
    expect(host.querySelector('dd.text-success-emphasis')?.textContent).toBe('0');
    await render(<SessionHealthDebrief debrief={{ ...sample, suspension: { ...sample.suspension, bottom_out_count: null } }} />);
    expect(host.querySelector('dd.text-body-secondary')?.textContent).toBe('Unknown');
    await render(<SessionHealthDebrief debrief={sample} isLoading />);
    expect(host.querySelector('[role="status"][aria-live="polite"][aria-busy="true"] .spinner-border[aria-hidden="true"]')).not.toBeNull();
  });

  it('associates metric selector label and live status regions in AnalysisSessionVisuals', async () => {
    const base = { activeCanvasData: [], baseCanvasData: [], compareSessionData: [], fallbackDebrief: sample, selectedMetric: 'speed' as const, primaryLap: 1, compareLap: -1, isRecording: false, isSavedSession: true, onSelectMetric: vi.fn(), t: (s: string) => s };
    await render(<AnalysisSessionVisuals {...base} isLoading activeSession={[]} />);
    expect(host.querySelector('[role="status"][aria-live="polite"][aria-busy="true"] .spinner-border[aria-hidden="true"]')).not.toBeNull();
    await render(<AnalysisSessionVisuals {...base} isLoading={false} activeSession={[]} />);
    expect(host.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain('No data recorded');
    await render(<AnalysisSessionVisuals {...base} isLoading={false} activeSession={[{ time: 0, PositionX: 0, PositionZ: 0, SpeedMetersPerSecond: 10, CurrentEngineRpm: 3000, Gear: 2, AccelInput: 50, BrakeInput: 0, AccelerationX: 0, AccelerationZ: 0, TireSlipAngle: [0, 0, 0, 0], TireSlipRatio: [0, 0, 0, 0], TireTemp: [80, 80, 80, 80], SuspTravel: [0.5, 0.5, 0.5, 0.5] }]} />);
    const select = host.querySelector('select');
    const label = host.querySelector(`label[for="${CSS.escape(select?.id ?? '')}"]`);
    expect([Boolean(select?.id), label?.textContent?.includes('Analysis Metric'), host.querySelectorAll('section[aria-labelledby]').length]).toEqual([true, true, 5]);
  });
});
