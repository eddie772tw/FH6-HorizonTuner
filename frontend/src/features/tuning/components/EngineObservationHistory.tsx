import { useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import type { EngineObservation } from '../../../domain/tuning/types';
import { savedCaptureSaveRequest } from '../captureDownload';
import { useFileSave } from '../../../hooks/useFileSave';

export function EngineObservationHistory({ entries, compatibleIds, reuse, storageError, busy = false }: {
  entries: EngineObservation[]; compatibleIds: string[]; reuse: (id: string) => void | Promise<void>; storageError: boolean; busy?: boolean;
}) {
  const { settings, t } = useSettings();
  const { save, isSaving } = useFileSave();
  const [confirmed, setConfirmed] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const selected = entries.find(e => e.id === selectedId) || entries[entries.length - 1];
  if (!entries.length) return <p className="small text-body-secondary" role="status">{t('No saved engine observations are available for this vehicle. Follow Data Out to collect new data.')}</p>;
  return <details className="glass-panel p-3 mb-3"><summary>{t('Saved engine observations ({count})', { count: entries.length })}</summary>
    <p className="small mt-2">{t('Suspension and tire edits preserve engine observations. Reuse requires confirmation that the powertrain configuration is unchanged.')}</p>
    {storageError && <p role="status">{t('The engine observation is available in this page but could not be saved to device storage.')}</p>}
    <select className="form-select" aria-label={t('Saved engine observations')} value={selected?.id} onChange={e => { setSelectedId(e.target.value); setConfirmed(false); }}>
      {entries.map(e => <option key={e.id} value={e.id}>{new Date(e.capturedAt).toLocaleString(settings?.language || undefined)} · {Math.round(e.data.engineMaxRpm || 0)} RPM · {t(compatibleIds.includes(e.id) ? 'Inputs compatible' : 'Review only')}</option>)}
    </select>
    <label className="d-flex gap-2 my-3"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{t('The engine, drivetrain and installed powertrain parts are unchanged, including same-PI changes.')}</label>
    <button className="btn btn-outline-primary" disabled={busy || !confirmed || !selected || !compatibleIds.includes(selected.id)} onClick={() => { if (selected) void reuse(selected.id); setConfirmed(false); }}>{t('Reuse the confirmed engine observation')}</button>
    <button className="btn btn-outline-secondary ms-2" disabled={isSaving} onClick={() => {
      if (selected) void save(savedCaptureSaveRequest('/engine-observations/' + encodeURIComponent(selected.id) + '/capture', 'engine-capture.json'));
    }}>{t('Export recorded frames')}</button>
    <details className="mt-2"><summary>{t('Observation data')}</summary><pre className="small overflow-auto" style={{ maxHeight: 260 }}>{JSON.stringify(selected, null, 2)}</pre></details>
  </details>;
}
