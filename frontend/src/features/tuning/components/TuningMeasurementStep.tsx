import { useEffect, useId } from 'react';
import { captureSaveRequest } from '../captureDownload';
import { useFileSave } from '../../../hooks/useFileSave';
import { useSettings } from '../../../context/SettingsContext';
import { LiveDynoCurveCanvas } from './LiveDynoCurveCanvas';
import { canFinishAdditionalMeasurement } from '../tuneSessionController';
import { useTuneSession } from '../TuneSessionProvider';
import { guidanceText } from '../measurementGuidance';

export function TuningMeasurementStep({ carId, enabled, offline = false }: { carId: string; enabled: boolean; offline?: boolean }) {
  const { t } = useSettings();
  const { save, isSaving } = useFileSave();
  const session = useTuneSession();
  const measurement = session.engineMeasurement;
  const id = useId();

  useEffect(() => {
    session.engineMeasurement.ensureStarted(enabled);
  }, [enabled, session.engineMeasurement]);

  const state = measurement.state;
  const readiness = measurement.readiness;
  const complete = enabled && measurement.phase === 'complete' && state.status !== 'blocked' && state.carId === carId;
  const canFinishExtra = enabled
    && canFinishAdditionalMeasurement(measurement.phase, measurement.autoFinish, measurement.sampleCount,
      measurement.hasReadySnapshot, state.status)
    && !['car-mismatch', 'identity-incomplete'].includes(state.guidance);
  const guidance = measurement.phase === 'invalidated' ? 'identity-changed'
    : measurement.phase === 'complete'
      ? (state.status === 'blocked' || state.carId !== carId ? state.guidance : 'ready')
      : ['timestamp-stalled', 'rpm-coverage-low', 'rpm-coverage-high', 'bins-insufficient'].includes(readiness?.guidance ?? '')
        ? readiness!.guidance : state.guidance;
  const pendingSave = session.engine.pendingSave;
  const blockedReason = offline
    ? t('Offline selection does not supply live telemetry. Follow Data Out to collect new data.')
    : !enabled
      ? t('Enter valid weight, front weight percentage and power in Step 1 first.')
      : undefined;
  const saveReason = pendingSave ? t('Saving engine data…') : blockedReason ?? (!complete ? t(guidanceText[guidance]) : undefined);
  const extraReason = pendingSave ? t('Saving engine data…') : blockedReason ?? (!canFinishExtra ? t(guidanceText[guidance]) : undefined);
  const controlReason = pendingSave ? t('Saving engine data…') : blockedReason;
  const exportReason = isSaving ? t('Saving...') : !measurement.sampleCount ? t('No capture data available to download') : undefined;
  const actionReason = saveReason ?? extraReason ?? controlReason;
  const renderAction = (
    label: string,
    variant: string,
    disabledReason: string | undefined,
    onClick: () => void,
    { busy = false, describedBy }: { busy?: boolean; describedBy?: string } = {},
  ) => (
    <span className="d-inline-flex" title={disabledReason} style={disabledReason ? { cursor: 'not-allowed' } : undefined}>
      <button type="button" className={`btn ${variant} d-inline-flex align-items-center gap-2`}
        disabled={Boolean(disabledReason)} aria-busy={busy} aria-describedby={describedBy}
        style={disabledReason ? { pointerEvents: 'none' } : undefined} onClick={onClick}>
        {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
        <span>{label}</span>
      </button>
    </span>
  );

  return (
    <section className="glass-panel p-4" aria-labelledby={`${id}-title`} style={{ color: 'var(--text-primary)' }}>
      <h3 id={`${id}-title`} className="fs-5">{t('Prepare engine data for gearing')}</h3>
      <div id={`${id}-status`} role="status" aria-live="polite" className="mb-3" style={{ minHeight: '3rem' }}>
        {offline ? t('Offline selection does not supply live telemetry. Follow Data Out to collect new data.') : !enabled ? t('Enter valid weight, front weight percentage and power in Step 1 first.') :
          canFinishExtra ? t('A usable result is retained. Continue driving to add data, or finish additional collection before calculating.') :
            measurement.phase === 'paused' ? t('Collection paused. Resume when you are ready to drive.') :
              (guidance === 'ready' || guidance === 'timestamp-stalled' || guidance === 'telemetry-disconnected')
              ? t('A usable result is retained. Continue driving to add data, or finish additional collection before calculating.')
              : t(guidanceText[guidance])}
      </div>
      <div className="mb-3">
        <LiveDynoCurveCanvas state={state} height={180} />
      </div>
      <ul>
        <li>{t('Engine limit received')}: {state.engineMaxRpm ? `${Math.round(state.engineMaxRpm)} RPM` : t('Waiting')}
          {state.effectiveRedline ? ` · ${t('Effective limit')}: ${Math.round(state.effectiveRedline)} RPM` : ''}
        </li>
        <li>{t('Clean acceleration data')}: {t('{collected} / {required} seconds', { collected: (state.acceptedMs / 1000).toFixed(1), required: readiness ? readiness.minimumAcceptedMs / 1000 : '—' })}</li>
        <li>{t('Low rev range')}: {t(readiness?.lowRpmCoverage ? 'Collected' : 'Still needed')}</li>
        <li>{t('High rev range')}: {t(readiness?.highRpmCoverage ? 'Collected' : 'Still needed')}
          {readiness?.cutoffDetected ? ` (${t('Cutoff detected')})` : readiness?.powerDropoffDetected ? ` (${t('Powerband roll-off')})` : ''}
        </li>
        <li>{t('Rev range coverage')}: {t('{count} / {required} required sample bands', { count: readiness?.binCount ?? '—', required: readiness?.minimumBins ?? '—' })}</li>
        {state.powerbandStartRpm && state.powerbandEndRpm && (
          <li>{t('Observed powerband')}: {Math.round(state.powerbandStartRpm)} - {Math.round(state.powerbandEndRpm)} RPM</li>
        )}
      </ul>
      {!measurement.autoFinish && measurement.phase !== 'complete' && <p role="status">{t('Additional collection is active. Finish when you have completed another run; the last usable result remains available after returning to the menu.')}</p>}
      {state.maxObservedNormalizedSlip !== undefined && <p className="small">
        {t('Maximum observed normalized tire slip')}: {state.maxObservedNormalizedSlip.toFixed(2)}
        {' · '}{t('Not a physical slip percentage')}
      </p>}
      <div className="d-flex gap-2 flex-wrap">
        {measurement.phase === 'complete' && renderAction(t('Collect more without restarting'), 'btn-outline-secondary', saveReason, measurement.collectMore, { describedBy: saveReason ? `${id}-action-reason` : undefined })}
        {!measurement.autoFinish && measurement.phase !== 'complete' && renderAction(t('Finish additional collection'), 'btn-outline-primary', extraReason, measurement.finishAdditional, { describedBy: extraReason ? `${id}-action-reason` : undefined })}
        {measurement.phase !== 'complete' && measurement.phase !== 'invalidated' && renderAction(t(measurement.phase === 'paused' ? 'Resume collection' : 'Pause collection'), 'btn-outline-secondary', controlReason, measurement.pauseOrResume, { describedBy: controlReason ? `${id}-action-reason` : undefined })}
        {renderAction(t('Restart collection'), 'btn-outline-secondary', controlReason, () => measurement.restart(enabled), { describedBy: controlReason ? `${id}-action-reason` : undefined })}
        {renderAction(t('Export collected frames'), 'btn-outline-secondary', exportReason, () => void save(captureSaveRequest(measurement.captureSnapshot(), 'engine-attempt.json')), { busy: isSaving, describedBy: exportReason ? `${id}-export-reason` : undefined })}
        {renderAction(t(pendingSave ? 'Saving engine data…' : 'Save engine data & calculate'), 'btn-primary', saveReason, measurement.complete, { busy: pendingSave, describedBy: saveReason ? `${id}-action-reason` : undefined })}
      </div>
      <div className="mt-2 d-flex flex-column gap-1" style={{ minHeight: '2.5rem' }}>
        <p id={`${id}-action-reason`} className="small text-body-secondary mb-0" hidden={!actionReason}>{actionReason ?? ''}</p>
        <p id={`${id}-export-reason`} className="small text-body-secondary mb-0" hidden={!exportReason}>{exportReason ?? ''}</p>
      </div>
    </section>
  );
}
