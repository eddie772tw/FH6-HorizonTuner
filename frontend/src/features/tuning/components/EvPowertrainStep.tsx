import { useEffect, useRef, useState } from 'react';
import { useCarParams } from '../../../context/CarParamsContext';
import { useSettings } from '../../../context/SettingsContext';
import { useTelemetry } from '../../../hooks/useTelemetry';
import { useFileSave } from '../../../hooks/useFileSave';
import { useLocalCalculationState } from '../useLocalCalculation';
import type { EvGearingResult } from '../../../domain/tuning/ev/types';
import { useTuneSession } from '../TuneSessionProvider';
import { captureSaveRequest } from '../captureDownload';
import { EvGearboxSetup } from './EvGearboxSetup';
import { EvEvidencePanel } from './EvEvidencePanel';

export function EvPowertrainStep({ enabled, onBusyChange }: { enabled: boolean; onBusyChange?: (busy: boolean) => void }) {
  const { t } = useSettings();
  const { carId, carParams, setCarParams, saveCarParams, selectionSource } = useCarParams();
  const offline = selectionSource === 'saved';
  const { isConnected } = useTelemetry();
  const session = useTuneSession();
  const m = session.evMeasurement;
  const setup = session.profile?.evGearbox;
  const { save, isSaving } = useFileSave();
  const [candidate, setCandidate] = useState<number | null>(setup?.finalDrive ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const latestKey = useRef(m.key); latestKey.current = m.key;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; onBusyChange?.(false); }; }, [onBusyChange]);
  useEffect(() => setCandidate(setup?.finalDrive ?? null), [m.key]);
  const setupValidation = useLocalCalculationState<{ ready: boolean }>('/api/tuning/ev-profile', { isElectric: true, evGearbox: setup });
  const setupValid = setupValidation.value?.ready === true;
  const previewRequest = useLocalCalculationState<{ evidenceStatus: 'unverified-preview'; result: EvGearingResult | null }>('/api/tuning/ev-preview', setup && m.state.status !== 'blocked' && m.phase !== 'collecting' && !m.pendingSamples
    ? { setup, candidateFinalDrive: candidate, measurements: m.state.gears } : null);
  const preview = previewRequest.value?.result ?? null;
  const recording = m.phase === 'collecting';
  const result = m.result;
  const run = async (operation: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true; onBusyChange?.(true);
    setSaving(true); setError('');
    const origin = m.key;
    try { await operation(); }
    catch { if (mounted.current && latestKey.current === origin) setError('EV setup could not be saved. Try again.'); }
    finally { inFlight.current = false; if (mounted.current) { setSaving(false); onBusyChange?.(false); } }
  };
  const start = () => {
    const origin = m.key;
    return run(async () => { await saveCarParams(); if (mounted.current && latestKey.current === origin) m.restart(); });
  };
  return <section className="d-flex flex-column gap-3" aria-label={t('EV measurement & gearing')}>
    <div className="workspace-section">
      <h3 className="workspace-section-heading workspace-panel-header">{t('EV measurement & gearing')} <span className="badge text-bg-secondary">{t('Foundation model')}</span></h3>
    </div>
    <div className="glass-panel p-3">
      <EvGearboxSetup key={carId} value={setup} disabled={recording || saving} t={t}
        onChange={evGearbox => carParams && setCarParams({ ...carParams, evGearbox })} />
    </div>
    <EvEvidencePanel t={t} />
    <div className="glass-panel p-3">
      <div role="status" aria-live="polite" style={{ minHeight: '3rem' }}>
        {saving ? t('Saving changes. Wait before navigating.') : offline ? t('Offline selection does not supply live telemetry. Follow Data Out to collect new data.') : error || m.calculationError ? t(error || m.calculationError!) : m.transportError ? t('EV measurement transport is unavailable. Pending frames are retained; retrying.') : m.phase === 'invalidated' ? t('The vehicle, build or driving session changed. Restart EV collection.') :
          !isConnected ? t('Connect the game and enable Data Out to start receiving driving data.') :
          setupValidation.status === 'error' ? t('Tuning calculation is unavailable. Retrying…') :
          setupValidation.status === 'pending' ? t('Calculating tuning results…') :
          !setupValid ? t('Confirm the current EV gearbox before recording.') :
          t(recording ? 'EV collection is active. You can switch to the game now.' : result ? 'EV calculation is ready.' : 'Pause collection after all gear runs, then calculate the EV baseline.')}
        <div className="small text-body-secondary">{t('Collected frames: {count} / {max} · {phase}', { count: m.sampleCount, max: 30000, phase: t(m.phase) })}</div>
        {m.warnings?.map(reason => <div className="small text-body-secondary" key={reason}>{t(reason)}</div>)}
      </div>
      <div className="table-responsive">
        <table className="table table-sm">
          <thead><tr><th>{t('Gear')}</th><th>{t('Clean acceleration data')}</th><th>{t('RPM')}</th><th>{t('Zero-output samples')}</th><th>{t('Measurement status')}</th></tr></thead>
          <tbody>{(setup?.gearRatios ?? []).map((_, i) => {
            const g = m.state.gears.find(v => v.gear === i + 1);
            return <tr key={i}><th>{i + 1}</th><td>{((g?.acceptedMs ?? 0) / 1000).toFixed(1)} s</td>
              <td>{g ? Math.round(g.lowestRpm) + '–' + Math.round(g.highestRpm) : '—'}</td>
              <td>{g?.zeroOutputSamples ?? 0}</td><td>{t(g && m.readyGears?.includes(g.gear) ? 'Collected' : 'Still needed')}
                {m.diagnostics?.find(d => d.gear === i + 1)?.reasons.map(reason => <div className="small" key={reason}>{t(reason)}</div>)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <div className="d-flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={offline || !enabled || !setupValid || recording || saving}
          onClick={() => void start()}>{t(saving ? 'Saving vehicle parameters…' : m.sampleCount ? 'Save parameters & restart EV collection' : 'Save parameters & start EV collection')}</button>
        <button className="btn btn-outline-secondary" disabled={saving || m.source === 'saved' || !['collecting', 'paused'].includes(m.phase)}
          onClick={m.pauseOrResume}>{t(recording ? 'Pause collection' : 'Resume collection')}</button>
        <button className="btn btn-outline-secondary" disabled={!m.sampleCount || isSaving}
          onClick={() => void save(captureSaveRequest(m.snapshot(), 'ev-measurement.json'))}>{t('Export EV data')}</button>
      </div>
    </div>
    <div className="glass-panel p-3">
      <label className="form-label" htmlFor="ev-candidate-fd">{t('Candidate final drive')}</label>
      <input id="ev-candidate-fd" type="number" className="form-control mb-2" min="0.01" max="20" step="0.01"
        disabled={saving || !setup?.finalDriveAdjustable || setup.finalDrive === null} placeholder={t('Unknown / not shown')}
        value={candidate ?? ''} onChange={e => setCandidate(e.target.value === '' ? null : Number(e.target.value))} />
      <button className="btn btn-primary" disabled={saving || offline || !enabled || recording || m.phase === 'invalidated' || !preview}
        onClick={() => void run(() => m.calculate(candidate))}>{t('Calculate EV model')}</button>
      {previewRequest.status === 'pending' && <p role="status">{t('Calculating tuning results…')}</p>}
      {previewRequest.status === 'error' && <p role="status">{t('Tuning calculation is unavailable. Retrying…')}</p>}
    </div>
    {result && <div className="glass-panel p-3">
      <h4 className="fs-6">{t(result.basis === 'measured-baseline' ? 'Measured EV baseline' : 'EV ratio preview')}</h4>
      <p>{t('Final Drive')}: {result.finalDrive?.toFixed(2) ?? t('Unknown / not shown')} · {t('Gear Ratios')}: {result.gears.map(v => v?.toFixed(2) ?? t('Unknown / not shown')).join(' / ')}</p>
      <div className="table-responsive"><table className="table table-sm">
        <thead><tr><th>{t('Gear')}</th><th>{t('Observed powerband')}</th><th>{t('Peak power')}</th><th>{t('RPM boundary')}</th><th>{t('Boundary speed')}</th></tr></thead>
        <tbody>{result.envelopes.map(e => <tr key={e.gear}><th>{e.gear}</th>
          <td>{Math.round(e.powerBandStartRpm)}–{Math.round(e.powerBandEndRpm)} RPM</td><td>{e.peakPowerKw.toFixed(1)} kW</td>
          <td>{Math.round(e.boundRpm)} RPM · {t(e.boundKind === 'observed-cut' ? 'Observed output interruption' : 'Measured range only')}</td>
          <td>{e.boundSpeedKmh.toFixed(1)} km/h</td></tr>)}</tbody>
      </table></div>
      <p className="small text-body-secondary">{t('Boundary speed is a kinematic estimate, not a predicted top speed. Road load, traction and shift losses are not identified. Power bands use 95% of the observed peak; they are not shift targets.')}</p>
    </div>}
  </section>;
}
