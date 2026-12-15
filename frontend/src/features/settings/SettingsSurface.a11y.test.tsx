// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../../context/SettingsContext';
import { ToastProvider } from '../../context/ToastContext';
import { backendFetch } from '../../services/backend';
import * as updaterService from '../../services/updaterService';
import { SettingsSurface } from './SettingsSurface';
import { UpdateSettingsCard } from './components/UpdateSettingsCard';

vi.mock('../../services/backend', () => ({ backendFetch: vi.fn(), backendHttpUrl: vi.fn((p: string) => p) }));
vi.mock('../../services/updaterService', async (orig) => ({ ...(await orig<typeof updaterService>()), isTauriEnvironment: vi.fn(), checkForAppUpdates: vi.fn() }));
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('SettingsSurface, Discord & UpdateSettingsCard a11y', () => {
  let host: HTMLDivElement;
  let root: Root;
  const wrap = (node: ReactNode) => act(async () => { root.render(<ToastProvider><SettingsProvider>{node}</SettingsProvider></ToastProvider>); });
  beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); vi.mocked(backendFetch).mockReset(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

  it('exposes loading live status, describedby bindings, input hints, and high-contrast alerts', async () => {
    let resolveSettings!: (res: Response) => void;
    vi.mocked(backendFetch).mockImplementation(async (p) => {
      if (p === '/api/settings') return new Promise<Response>((r) => { resolveSettings = r; });
      if (p === '/api/languages') return json([{ code: 'en-us', name: 'English' }]);
      if (p === '/api/diagnostics/discord-presence') return json({ configured: true, state: 'waiting_for_telemetry', lastError: 'IPC pipe busy', lastTelemetryAt: null, lastAttemptAt: null, connectionAttempts: 1, updatesSent: 2, reconnects: 0 });
      if (p === '/api/settings/storage-overview') return json({ format: 'fh6-settings/v2', schema_version: 2, data_root: 'AppData', total_bytes: 1024, entries: [], last_backup: null, capabilities: {} });
      return json({});
    });
    const dev = { available: true, enabled: false, busy: false, error: 'Toggle failed', setEnabled: vi.fn(async () => {}) };
    await wrap(<SettingsSurface developer={dev} />);
    const loading = host.querySelector('[role="status"][aria-live="polite"]');
    expect([loading?.className.includes('text-primary-emphasis'), /\btext-primary\b(?!-)/.test(loading?.className ?? ''), loading?.querySelector('.spinner-border')?.getAttribute('aria-hidden')]).toEqual([true, false, 'true']);
    await act(async () => { resolveSettings(json({ language: 'en-us', forward_telemetry_enabled: true, tuning_diagnostics_enabled: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    for (const id of ['settings-language', 'settings-unit-general', 'settings-unit-power', 'settings-unit-spring', 'settings-telemetry-port', 'settings-forward-host', 'settings-forward-port']) {
      expect(host.querySelector(`#${id}`)?.getAttribute('aria-describedby')).toBe(`${id}-description`);
      expect(host.querySelector(`#${id}-description`)?.textContent?.trim()).toBeTruthy();
    }
    for (const id of ['#settings-telemetry-port', '#settings-forward-port']) {
      const port = host.querySelector<HTMLInputElement>(id);
      expect([port?.min, port?.max, port?.inputMode]).toEqual(['1', '65535', 'numeric']);
    }
    const forwardHost = host.querySelector<HTMLInputElement>('#settings-forward-host');
    expect([forwardHost?.getAttribute('spellcheck'), forwardHost?.autocomplete, host.querySelector('[role="alert"]')?.className.includes('text-danger-emphasis')]).toEqual(['false', 'off', true]);
    const ipcAlert = Array.from(host.querySelectorAll('[role="alert"]')).find((e) => e.textContent?.includes('IPC pipe busy'));
    expect([ipcAlert?.className.includes('text-warning-emphasis'), ipcAlert?.querySelector('code')?.className.includes('text-break'), host.querySelector('.text-warning')]).toEqual([true, true, null]);
    expect(Array.from(host.querySelectorAll('.badge')).find((b) => b.textContent === 'Waiting for telemetry')?.className).toContain('text-bg-warning');
  });

  it('tracks UpdateSettingsCard aria-busy, dialog trigger state, and contrast tokens', async () => {
    vi.mocked(backendFetch).mockImplementation(async (p) => json(p === '/api/settings' ? { language: 'en-us' } : []));
    vi.mocked(updaterService.isTauriEnvironment).mockReturnValue(true);
    let resolveUpdate!: (u: updaterService.UpdateInfo | null) => void;
    vi.mocked(updaterService.checkForAppUpdates).mockImplementation(() => new Promise((r) => { resolveUpdate = r; }));
    await wrap(<UpdateSettingsCard />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const checkBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Check for Updates'))!;
    await act(async () => { checkBtn.click(); });
    expect([checkBtn.getAttribute('aria-busy'), checkBtn.disabled, checkBtn.querySelector('.spinner-border')?.getAttribute('aria-hidden'), checkBtn.querySelector('.spinner-border')?.hasAttribute('role')]).toEqual(['true', true, 'true', false]);
    await act(async () => { resolveUpdate({ version: '1.9.0', currentVersion: '1.8.0', body: 'Notes' }); });
    const viewBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('View Update'))!;
    expect([viewBtn.getAttribute('aria-haspopup'), viewBtn.getAttribute('aria-expanded')]).toEqual(['dialog', 'true']);
    await act(async () => { document.body.querySelector<HTMLButtonElement>('[role="dialog"] .btn-close')?.click(); });
    expect([viewBtn.getAttribute('aria-expanded'), host.querySelector('.text-warning'), host.querySelector('.text-warning-emphasis')?.textContent?.includes('1.9.0')]).toEqual(['false', null, true]);
    expect(host.querySelector('code')?.className).toMatch(/\btext-primary-emphasis\b.*\btext-break\b/);
  });

  it('keeps the race_recording switch in Lite settings while Full moves it to Race Recorder', async () => {
    vi.mocked(backendFetch).mockImplementation(async (p) => {
      if (p === '/api/settings') return json({ language: 'en-us', race_recording: false });
      if (p === '/api/languages') return json([{ code: 'en-us', name: 'English' }]);
      if (p === '/api/settings/storage-overview') return json({ format: 'fh6-settings/v2', schema_version: 2, data_root: 'AppData', total_bytes: 1024, entries: [], last_backup: null, capabilities: {} });
      return json({});
    });

    await wrap(<SettingsSurface variant="full" />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(host.querySelector('#chk-race-rec')).toBeNull();

    await wrap(<SettingsSurface variant="lite" />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const toggle = host.querySelector<HTMLInputElement>('#chk-race-rec');
    expect(toggle).not.toBeNull();
    expect(toggle?.checked).toBe(false);

    await act(async () => { toggle?.click(); });
    expect(vi.mocked(backendFetch)).toHaveBeenCalledWith(
      '/api/settings',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ race_recording: true }),
      }),
    );
  });
});
