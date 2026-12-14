// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionsStateProvider } from './SessionsStateProvider';
import { SessionsWorkspace } from './SessionsWorkspace';

const recorderMock = vi.hoisted(() => ({
  isRecording: false,
  recordingCount: 0,
  recordingSeconds: 0,
  manualMode: 'circuit' as const,
  recordingMode: 'circuit' as const,
  armed: false,
  armedRouteId: null,
  currentSessionId: null,
  currentSession: [],
  loadedSession: null,
  savedSessions: [
    { session_id: 'race-1', filename: 'race-1', recording_mode: 'circuit', total_laps: 2, car_name: 'GT-R', best_lap_time: 60 },
  ],
  fetchSavedSessionsList: vi.fn(async () => {}),
  setLoadedSession: vi.fn(),
  loadSessionLaps: vi.fn(async () => []),
  exportMoTecCsv: vi.fn(),
  isExporting: false,
  openInMoTec: vi.fn(async () => ({ message: '' })),
  downloadMoTecTemplate: vi.fn(),
  fetchSessionDebrief: vi.fn(async () => null),
  startManualRecording: vi.fn(async () => {}),
  stopManualRecording: vi.fn(async () => {}),
  armRoute: vi.fn(async () => {}),
  disarmRoute: vi.fn(async () => {}),
  clearCurrentSession: vi.fn(async () => {}),
  saveCurrentSessionToBackend: vi.fn(async () => {}),
}));

const analysisDataMock = vi.hoisted(() => ({
  sessionPoints: [
    { time: 0, LapNumber: 1, PositionX: 0, PositionZ: 0, SpeedMetersPerSecond: 30 },
    { time: 1, LapNumber: 1, PositionX: 30, PositionZ: 0, SpeedMetersPerSecond: 35 },
  ],
  lapsList: [{ lap_number: 1, complete: true, lap_time: 60, max_speed: 200 }],
  sessionMetadata: null,
}));

vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({
    t: (k: string) => k,
    settings: { language: 'en-us', motec_native_enabled: false, race_recording: false },
    updateSettings: vi.fn(async () => {}),
  }),
}));
vi.mock('../../context/TelemetryRecorderContext', () => ({ useTelemetryRecorder: () => recorderMock }));
vi.mock('../../hooks/useTelemetry', () => ({ useTelemetry: () => ({ data: null }) }));
vi.mock('../analysis/useCustomRoutes', () => ({
  useCustomRoutes: () => ({
    routes: [],
    selectedRouteId: null,
    setSelectedRouteId: vi.fn(),
    saveRoute: vi.fn(),
    deleteRoute: vi.fn(),
    importRoutes: vi.fn(),
    exportRoute: vi.fn(),
  }),
}));
vi.mock('../analysis/useAnalysisSessionData', () => ({ useAnalysisSessionData: () => analysisDataMock }));
vi.mock('../analysis/ManualRecordingToolbar', () => ({
  default: () => <div data-testid="recorder-controls">Manual Recording Toolbar</div>,
}));
vi.mock('../analysis/AnalysisRouteSection', () => ({
  default: () => <div data-testid="route-controls">Route Section</div>,
}));
vi.mock('../analysis/SessionTrimSummaryCard', () => ({
  default: () => <div data-testid="trim-summary">Trim Summary</div>,
}));
vi.mock('../analysis/AnalysisSessionToolbar', () => ({
  default: ({ lapOnly, onSelectSession }: { lapOnly?: boolean; onSelectSession: (id: string) => void }) => (
    <div data-testid="analysis-toolbar" data-lap-only={String(Boolean(lapOnly))}>
      <button type="button" data-testid="select-race" onClick={() => onSelectSession('race-1')}>Select</button>
    </div>
  ),
}));
vi.mock('../analysis/LapCheckpoints', () => ({
  LapCheckpoints: () => <div data-testid="lap-checkpoints">Lap Checkpoints</div>,
}));
vi.mock('../analysis/FullRunTimeline', () => ({
  FullRunTimeline: () => <div data-testid="full-run-timeline">Full Run Timeline</div>,
}));
vi.mock('../analysis/AnalysisSessionVisuals', () => ({
  default: () => <div data-testid="analysis-visuals">Analysis Session Visuals</div>,
}));
vi.mock('../analysis/MotecFieldMappingModal', () => ({ default: () => null }));

describe('SessionsWorkspace navigation tabs', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('exposes Race Recorder, Lap Analysis, and Full Run Analysis tabs with distinct controls', async () => {
    await act(async () => {
      root.render(
        <SessionsStateProvider>
          <SessionsWorkspace variant="full" onOpenSessions={vi.fn()} onOpenTune={vi.fn()} />
        </SessionsStateProvider>,
      );
    });

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map(tab => tab.textContent)).toEqual(['Race Recorder', 'Lap Analysis', 'Full Run Analysis']);

    // Select a saved session so timeline / checkpoints render in their respective panels.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="select-race"]')?.click();
    });

    // Default panel ("full") shows FullRunTimeline, not LapCheckpoints.
    expect(host.querySelector('[data-testid="analysis-toolbar"]')?.getAttribute('data-lap-only')).toBe('false');
    expect(host.querySelector('[data-testid="full-run-timeline"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="lap-checkpoints"]')).toBeNull();

    // ArrowLeft switches to Lap Analysis and renders LapCheckpoints without FullRunTimeline.
    await act(async () => {
      tabs[2].focus();
      tabs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('[data-testid="analysis-toolbar"]')?.getAttribute('data-lap-only')).toBe('true');
    expect(host.querySelector('[data-testid="lap-checkpoints"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="full-run-timeline"]')).toBeNull();

    // ArrowLeft again switches to Race Recorder controls.
    await act(async () => {
      tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(document.activeElement).toBe(tabs[0]);
    expect(host.querySelector('[data-testid="recorder-controls"]')).not.toBeNull();
    expect(host.querySelector('#chk-race-rec')).not.toBeNull();
    expect(host.querySelector('[data-testid="analysis-toolbar"]')).toBeNull();
  });
});
