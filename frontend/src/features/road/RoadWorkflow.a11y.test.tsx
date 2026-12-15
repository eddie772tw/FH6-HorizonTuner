// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoadValidationProvider } from './RoadValidationController';
import { RoadWorkflowView } from './RoadWorkflowView';
import { RoadPrepare } from './RoadPrepare';
import { RoadRunPanel } from './RoadRunPanel';
import { backendFetch } from '../../services/backend';
import type { RoadLive, RoadSetup, RoadWorkflow } from './roadTypes';

vi.mock('../../services/backend', () => ({ backendFetch: vi.fn() }));
vi.mock('../../context/SettingsContext', () => ({ useSettings: () => ({ t: (s: string) => s, settings: {} }) }));
vi.mock('../../context/CarParamsContext', () => ({ useCarParams: () => ({ carId: '42', carName: 'Test Car' }) }));

let host: HTMLDivElement, root: Root;
const render = (ui: ReactNode) => act(async () => root.render(ui));
const live: RoadLive = { identity: { ordinal: 42, performanceIndex: 800, drivetrain: 1 }, fresh: true, source: 'udp', activeRun: null, sampleCount: 10, state: 'ready', error: null };
const base = { workflowId: 'wf-1', createdAt: 1, schema: 'road-workflow/v1' as const };
const workflow: RoadWorkflow = { ...base, id: 'wf-1', kind: 'workflow', carName: 'Test Car', identity: live.identity!, identitySource: 'live', configuration: 'stock', event: { name: 'Circuit', format: 'circuit', conditions: 'dry', driverAssists: 'none' } };
const setup: RoadSetup = { ...base, id: 'setup-1', kind: 'setup', label: 'Baseline A', confirmationScope: 'confirmed', source: 'calculated', baselineSetupId: null, fields: {} };

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(backendFetch).mockImplementation(async path => ({ ok: true, json: async () => path === '/api/road/live' ? { ...live, fresh: false } : [] }) as Response);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('exposes disabled step lock hints and responsive select in RoadWorkflowView', async () => {
  await render(<RoadValidationProvider><RoadWorkflowView recommendation={null} carId="42" /></RoadValidationProvider>);
  expect(host.querySelector('select')?.classList.contains('mw-100')).toBe(true);
  const steps = Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Road workflow steps"] button'));
  expect(steps.map(b => [b.type, b.disabled])).toEqual([['button', false], ['button', true], ['button', true]]);
  expect(steps[0].getAttribute('aria-current')).toBe('step');
  for (const locked of steps.slice(1)) {
    expect([locked.style.pointerEvents, locked.parentElement?.style.cursor]).toEqual(['none', 'not-allowed']);
    expect(locked.parentElement?.getAttribute('title')).toContain('Create baseline A');
    expect(document.getElementById(locked.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Create baseline A');
  }
  const idleSubmit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect([idleSubmit.disabled, idleSubmit.getAttribute('aria-busy'), Boolean(idleSubmit.querySelector('.spinner-border'))]).toEqual([true, 'false', false]);
  const blockedCopy = 'Saved reports are available for review. Complete the current engine measurement to prepare a new validation run.';
  expect(host.textContent?.split(blockedCopy).length).toBe(2);
});

it('exposes required field cues, disabled reasons, and busy spinner in RoadPrepare', async () => {
  const draft = { name: '', format: 'circuit' as const, configuration: '', gameBuild: '', conditions: '', assists: '' };
  await render(<RoadPrepare live={live} busy={false} draft={draft} onDraftChange={vi.fn()} onCreate={vi.fn()} onCreated={vi.fn()} />);
  expect(host.querySelector('section')?.getAttribute('aria-labelledby')).toBe(host.querySelector('h2')?.id);
  expect(host.querySelector('[role="status"][aria-live="polite"]')?.classList.contains('text-bg-success')).toBe(true);
  const nameInput = host.querySelector<HTMLInputElement>('input[required]')!;
  expect([nameInput.getAttribute('aria-required'), Boolean(nameInput.closest('label')?.querySelector('[aria-hidden="true"]'))]).toEqual(['true', true]);
  const btn = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect([btn.disabled, btn.style.pointerEvents, btn.parentElement?.style.cursor]).toEqual([true, 'none', 'not-allowed']);
  expect(document.getElementById(btn.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Road event name');
  await render(<RoadPrepare live={live} busy={true} draft={{ ...draft, name: 'Horizon' }} onDraftChange={vi.fn()} onCreate={vi.fn()} onCreated={vi.fn()} />);
  const busyBtn = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect([busyBtn.getAttribute('aria-busy'), Boolean(busyBtn.querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['true', true]);
});

it('uses form-check inputs, disabled confirmation hints, and busy spinner in RoadRunPanel', async () => {
  await render(<RoadValidationProvider><RoadRunPanel workflow={workflow} setups={[setup]} selectedSetupId="setup-1" selectSetup={vi.fn()} live={live} busy={false} start={vi.fn()} stop={vi.fn()} currentInputSnapshot={{}} /></RoadValidationProvider>);
  const checks = Array.from(host.querySelectorAll<HTMLInputElement>('.form-check input.form-check-input'));
  expect(checks.map(c => [c.style.cursor, Boolean(host.querySelector(`label.form-check-label[for="${c.id}"]`))])).toEqual([['pointer', true], ['pointer', true]]);
  const startBtn = host.querySelector<HTMLButtonElement>('button.btn-primary')!;
  expect([startBtn.type, startBtn.disabled, startBtn.style.pointerEvents, startBtn.parentElement?.style.cursor]).toEqual(['button', true, 'none', 'not-allowed']);
  expect(document.getElementById(startBtn.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Confirm the current car');
  await render(<RoadValidationProvider><RoadRunPanel workflow={workflow} setups={[setup]} selectedSetupId="setup-1" selectSetup={vi.fn()} live={{ ...live, activeRun: { id: 'run-1', workflowId: 'wf-1' } }} busy={true} start={vi.fn()} stop={vi.fn()} currentInputSnapshot={{}} /></RoadValidationProvider>);
  const stopBtn = host.querySelector<HTMLButtonElement>('button.btn-primary')!;
  expect([stopBtn.type, stopBtn.getAttribute('aria-busy'), Boolean(stopBtn.querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['button', 'true', true]);
});
