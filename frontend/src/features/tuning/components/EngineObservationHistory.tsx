import { useId, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import type { EngineObservation } from '../../../domain/tuning/types';
import { savedCaptureSaveRequest } from '../captureDownload';
import { useFileSave } from '../../../hooks/useFileSave';

export function EngineObservationHistory({ entries, compatibleIds, reuse, storageError, busy = false }: {
  entries: EngineObservation[]; compatibleIds: string[]; reuse: (id: string) => void | Promise<void>; storageError: boolean; busy?: boolean;
}) {
  const { settings, t } = useSettings();
  const { save, isSaving } = useFileSave();
  const id = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const selected = entries.find(e => e.id === selectedId) || entries[entries.length - 1];
  if (!entries.length) return <p className="small text-body-secondary mb-0" role="status">{t('No saved engine observations are available for this vehicle. Follow Data Out to collect new data.')}</p>;
  const compatible = Boolean(selected && compatibleIds.includes(selected.id));
  const reuseReason = busy
    ? t('Saving engine data…')
    : !compatible
      ? t('This saved observation is review-only in the current vehicle/setup context. Follow Data Out to collect new evidence; selecting it again does not restore an invalidated recommendation.')
      : !confirmed
        ? t('Suspension and tire edits preserve engine observations. Reuse requires confirmation that the powertrain configuration is unchanged.')
        : undefined;
  const exportReason = isSaving ? t('Saving...') : undefined;
  return <details className="glass-panel p-3 mb-3"><summary className="fw-semibold" style={{ cursor: 'pointer' }}>{t('Saved engine observations ({count})', { count: entries.length })}</summary>
    <p id={`${id}-reuse-reason`} aria-live="polite" className="small mt-2">
      {reuseReason ?? t('Suspension and tire edits preserve engine observations. Reuse requires confirmation that the powertrain configuration is unchanged.')}
    </p>
    {storageError && <p role="status" className="small text-warning-emphasis">{t('The engine observation is available in this page but could not be saved to device storage.')}</p>}
    <select className="form-select" aria-label={t('Saved engine observations')} value={selected?.id} onChange={e => { setSelectedId(e.target.value); setConfirmed(false); }}>
      {entries.map(e => <option key={e.id} value={e.id}>{new Date(e.capturedAt).toLocaleString(settings?.language || undefined)} · {Math.round(e.data.engineMaxRpm || 0)} RPM · {t(compatibleIds.includes(e.id) ? 'Inputs compatible' : 'Review only')}</option>)}
    </select>
    <label className="d-flex align-items-start gap-2 my-3" style={{ cursor: 'pointer' }}>
      <input type="checkbox" className="form-check-input m-0 mt-1 flex-shrink-0" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
      <span>{t('The engine, drivetrain and installed powertrain parts are unchanged, including same-PI changes.')}</span>
    </label>
    <div className="d-flex flex-wrap gap-2">
      <span className="d-inline-flex" title={reuseReason} style={reuseReason ? { cursor: 'not-allowed' } : undefined}>
        <button type="button" className="btn btn-outline-primary d-inline-flex align-items-center gap-2"
          disabled={Boolean(reuseReason)} aria-busy={busy} aria-describedby={reuseReason ? `${id}-reuse-reason` : undefined}
          style={reuseReason ? { pointerEvents: 'none' } : undefined}
          onClick={() => { if (selected) void reuse(selected.id); setConfirmed(false); }}>
          {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
          <span>{t('Reuse the confirmed engine observation')}</span>
        </button>
      </span>
      <span className="d-inline-flex" title={exportReason} style={exportReason ? { cursor: 'not-allowed' } : undefined}>
        <button type="button" className="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
          disabled={isSaving} aria-busy={isSaving} aria-describedby={exportReason ? `${id}-export-reason` : undefined}
          style={isSaving ? { pointerEvents: 'none' } : undefined}
          onClick={() => {
            if (selected) void save(savedCaptureSaveRequest('/engine-observations/' + encodeURIComponent(selected.id) + '/capture', 'engine-capture.json'));
          }}>
          {isSaving && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
          <span>{t('Export recorded frames')}</span>
        </button>
      </span>
    </div>
    {exportReason && <p id={`${id}-export-reason`} aria-live="polite" className="small text-body-secondary mt-2 mb-0">{exportReason}</p>}
    <details className="mt-2"><summary style={{ cursor: 'pointer' }}>{t('Observation data')}</summary>
      <pre tabIndex={0} role="region" aria-label={t('Observation data')} className="small overflow-auto mt-2 mb-0 p-2 rounded border" style={{ maxHeight: 260 }}>{JSON.stringify(selected, null, 2)}</pre>
    </details>
  </details>;
}
