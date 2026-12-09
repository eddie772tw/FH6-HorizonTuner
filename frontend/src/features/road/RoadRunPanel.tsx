import { useEffect, useId, useMemo } from 'react';
import { useSettings } from '../../context/SettingsContext';
import type { RoadLive, RoadSetup, RoadWorkflow } from './roadTypes';
import { useRoadValidation } from './RoadValidationController';

interface Props { readOnly?: boolean; workflow: RoadWorkflow; setups: RoadSetup[]; selectedSetupId: string; selectSetup: (id: string) => void; live: RoadLive | null; busy: boolean; start: (body: unknown) => Promise<unknown>; stop: () => Promise<unknown>; currentInputSnapshot: Record<string, unknown> }
export function RoadRunPanel({ readOnly, workflow, setups, selectedSetupId, selectSetup, live, busy, start, stop, currentInputSnapshot }: Props) {
  const { t } = useSettings();
  const id = useId();
  const validation = useRoadValidation();
  const selected = setups.find(s => s.id === selectedSetupId);
  const active = live?.activeRun;
  const snapshotKey = JSON.stringify(currentInputSnapshot);
  const confirmationIdentity = useMemo(() => ({
    workflowId: workflow.id,
    setupId: selectedSetupId,
    activeRunId: active?.id || null,
    inputSnapshot: currentInputSnapshot,
    liveIdentity: live?.identity || null,
  }), [workflow.id, selectedSetupId, active?.id, currentInputSnapshot, live?.identity]);
  const observeConfirmation = validation.observeRunConfirmation;
  useEffect(() => {
    // A page's initial loading state is not evidence that the car has changed.
    if (live?.identity) observeConfirmation(confirmationIdentity);
  }, [confirmationIdentity, live?.identity, observeConfirmation]);
  const confirmation = validation.runConfirmationFor(confirmationIdentity);
  const inputsMatch = !workflow.recommendation || JSON.stringify(workflow.recommendation.inputSnapshot) === snapshotKey;
  const match = inputsMatch && live?.fresh && live.identity?.ordinal === workflow.identity.ordinal && live.identity?.performanceIndex === workflow.identity.performanceIndex && live.identity?.drivetrain === workflow.identity.drivetrain;
  const startReason = busy ? t('Saving changes…')
    : readOnly ? t('Saved reports are available for review. Complete the current engine measurement to prepare a new validation run.')
    : !match ? t('Connect fresh telemetry from this car to begin a new run. Saved results remain available.')
    : !confirmation.confirmed ? t('Confirm the current car and game values above before starting.')
    : !selected ? t('Select a setup to test before starting.') : '';
  const begin = async () => {
    if (!confirmation.confirmed || !selected) return;
    const condition = confirmation.unchanged ? 'unchanged' : 'unknown';
    const result = await start({ setupId: selected.id, settingsConfirmed: true, otherSettings: condition, tires: condition, conditions: condition, driverAssists: condition });
    if (result) validation.setRunConfirmation(confirmationIdentity, { confirmed: false, unchanged: false });
  };
  return <section className="glass-panel p-4" aria-labelledby={`${id}-heading`}>
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2"><h2 id={`${id}-heading`} className="h5 mb-0">{t('Drive one Road event')}</h2><span className="badge text-bg-secondary" role="status" aria-live="polite">{t(live?.state || 'Unknown')}</span></div>
    <p>{workflow.event.name} · {t(workflow.event.format === 'circuit' ? 'Circuit' : 'Sprint')} · {workflow.carName} · PI {workflow.identity.performanceIndex}</p>
    {active ? <>
      <p>{t(active.workflowId === workflow.id ? 'This Road run is being saved automatically.' : 'A different Road workflow is recording.')} {live?.sampleCount} {t('samples')}</p>
      <p className="text-body-secondary">{t('Drive the selected event. A partial run can be saved; completion is never inferred from elapsed samples.')}</p>
      <button type="button" className="btn btn-primary d-inline-flex align-items-center gap-2" disabled={busy} aria-busy={busy} onClick={() => void stop()}>
        {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
        {t('Stop and save observations')}
      </button>
    </> : <>
      <label className="form-label w-100">{t('Setting to test')}<select className="form-select mt-1" value={selectedSetupId} onChange={e => selectSetup(e.target.value)}>
        {setups.map((s, i) => <option key={s.id} value={s.id}>{s.label} · {i + 1} · {t(s.confirmationScope)}</option>)}
      </select></label>
      {selected && Object.keys(selected.fields).length > 0 && <div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('Parameter')}</th><th>{t('Apply in game')}</th><th>{t('Source')}</th></tr></thead><tbody>
        {Object.entries(selected.fields).map(([key, field]) => <tr key={key}><td>{t(key)}</td><td>{field.value} {field.unit}</td><td>{t(field.source)}</td></tr>)}
      </tbody></table></div>}
      <div className="form-check my-3">
        <input id={`${id}-confirmed`} type="checkbox" className="form-check-input" style={{ cursor: 'pointer' }} checked={confirmation.confirmed} onChange={e => validation.setRunConfirmation(confirmationIdentity, { confirmed: e.target.checked, unchanged: confirmation.unchanged })} />
        <label htmlFor={`${id}-confirmed`} className="form-check-label" style={{ cursor: 'pointer' }}>{t('I have confirmed the current car and applied the listed game values. Unlisted values remain unknown.')}</label>
      </div>
      <div className="form-check my-3">
        <input id={`${id}-unchanged`} type="checkbox" className="form-check-input" style={{ cursor: 'pointer' }} checked={confirmation.unchanged} onChange={e => validation.setRunConfirmation(confirmationIdentity, { confirmed: confirmation.confirmed, unchanged: e.target.checked })} />
        <label htmlFor={`${id}-unchanged`} className="form-check-label" style={{ cursor: 'pointer' }}>{t('Other settings, tires, event conditions and driver assists are unchanged for this comparison.')}</label>
      </div>
      <p className="small text-body-secondary">{t('Start recording before starting the event. All laps stay in this run. After recording, return here to review the saved result.')}</p>
      {!inputsMatch && <p role="alert" className="text-warning-emphasis small">{t('Vehicle inputs changed. Create a new baseline and confirm the game settings again.')}</p>}
      <div className="d-flex flex-wrap align-items-center gap-3">
        <span className="d-inline-flex" style={startReason ? { cursor: 'not-allowed' } : undefined} title={startReason || undefined}>
          <button type="button" className="btn btn-primary d-inline-flex align-items-center gap-2" disabled={Boolean(startReason)} aria-busy={busy} aria-describedby={startReason ? `${id}-start-hint` : undefined} style={startReason ? { pointerEvents: 'none' } : undefined} onClick={() => void begin()}>
            {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
            {t('Start Road recording')}
          </button>
        </span>
        {startReason && <span id={`${id}-start-hint`} className="small text-body-secondary">{startReason}</span>}
      </div>
    </>}
  </section>;
}
