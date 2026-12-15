// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CompanionApp from './CompanionApp';
import CompanionTelemetry from './CompanionTelemetry';

vi.mock('../../context/SettingsContext', () => ({ useSettings: () => ({ t: (s: string) => s }) }));
vi.mock('./useCompanionSession', () => ({
  useCompanionSession: () => ({ state: { hostOnline: false }, backendOnline: false, error: null, notice: null, commandBusy: false, send: vi.fn() }),
}));
vi.mock('../telemetry/TelemetryView', () => ({ default: ({ focusedCard }: { focusedCard: string }) => <div data-testid="telemetry-card" data-card={focusedCard} /> }));
vi.mock('./CompanionTuning', () => ({ default: () => <div /> }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  delete window.HorizonTunerCompanion;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('supports roving tabindex, arrow/home/end navigation, and tabpanel linkage in CompanionTelemetry', async () => {
  await act(async () => root.render(<CompanionTelemetry />));
  const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
  const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!;
  expect(tabs.map(t => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
  expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);
  await act(async () => { tabs[0].focus(); tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  expect(document.activeElement).toBe(tabs[1]);
  expect(tabs.map(t => t.tabIndex)).toEqual([-1, 0, -1, -1, -1]);
  expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1].id);
  await act(async () => { tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); });
  expect(document.activeElement).toBe(tabs[4]);
  await act(async () => { tabs[4].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  expect(document.activeElement).toBe(tabs[0]);
  await act(async () => { tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
  expect(document.activeElement).toBe(tabs[4]);
  await act(async () => { tabs[4].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); });
  expect(document.activeElement).toBe(tabs[0]);
});

it('exposes aria-current on active section nav and loading feedback on USB/LAN connect buttons', async () => {
  await act(async () => root.render(<CompanionApp />));
  const nav = Array.from(host.querySelectorAll<HTMLButtonElement>('nav.companion-tabs button.nav-link'));
  expect(nav.map(b => b.getAttribute('aria-current'))).toEqual(['page', null, null]);
  await act(async () => nav[2].click());
  expect(nav.map(b => b.getAttribute('aria-current'))).toEqual([null, null, 'page']);
  for (const mode of ['LAN', 'USB'] as const) {
    await act(async () => window.dispatchEvent(new CustomEvent('companion-native-connection', {
      detail: { state: 'LOADING', host: '127.0.0.1', port: '8001', error: null, mode, paired: true },
    })));
    const connectBtn = Array.from(host.querySelectorAll<HTMLButtonElement>('.companion-connection-actions button')).find(b => b.textContent?.includes(mode))!;
    expect(connectBtn.getAttribute('aria-busy')).toBe('true');
    expect(connectBtn.querySelector('.spinner-border[aria-hidden="true"]')).not.toBeNull();
  }
});
