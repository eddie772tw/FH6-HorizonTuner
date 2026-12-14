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
  savedSessions: [],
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
  activeSession: [],
  lapsList: [],
  compareSessionData: [],
  fullSessionTrackData: [],
  sessionMetadata: null,
  fallbackDebrief: {
    total_samples: 0,
    valid_laps: null,
    tire_thermals: { fl_avg: null, fr_avg: null, rl_avg: null, rr_avg: null, status: 'no_data' },
    suspension: { peak_travel_pct: null, bottom_out_count: null, status: 'no_data' },
    handling_balance: { understeer_pct: null, oversteer_pct: null, tendency: 'no_data' },
  },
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
  default: () => <div data-testid="analysis-toolbar">Analysis Session Toolbar</div>,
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

  it('exposes only Race Recorder and Post-Race Analysis tabs with distinct primary controls', async () => {
    await act(async () => {
      root.render(
        <SessionsStateProvider>
          <SessionsWorkspace variant="full" onOpenSessions={vi.fn()} onOpenTune={vi.fn()} />
        </SessionsStateProvider>,
      );
    });

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map(tab => tab.textContent)).toEqual(['Race Recorder', 'Post-Race Analysis']);

    // Default panel ("full") shows post-race analysis controls, not recorder controls.
    expect(host.querySelector('[data-testid="analysis-toolbar"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="analysis-visuals"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="recorder-controls"]')).toBeNull();

    // Keyboard ArrowLeft moves from Post-Race Analysis to Race Recorder and changes primary controls.
    await act(async () => {
      tabs[1].focus();
      tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });

    expect(document.activeElement).toBe(tabs[0]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(host.querySelector('[data-testid="recorder-controls"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="route-controls"]')).not.toBeNull();
    expect(host.querySelector('#chk-race-rec')).not.toBeNull();
    expect(host.querySelector('[data-testid="analysis-toolbar"]')).toBeNull();
  });
});
