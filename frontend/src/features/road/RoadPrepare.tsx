import React, { useId } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useCarParams } from '../../context/CarParamsContext';
import type { RoadLive, RoadWorkflow } from './roadTypes';
import type { RoadPrepareDraft } from './RoadValidationController';

interface Props {
  live: RoadLive | null;
  busy: boolean;
  blockedReason?: string;
  draft: RoadPrepareDraft;
  onDraftChange: (draft: RoadPrepareDraft) => void;
  onCreate: (body: unknown) => Promise<RoadWorkflow | null>;
  onCreated: (id: string) => void;
}
export function RoadPrepare({ live, busy, blockedReason, draft, onDraftChange, onCreate, onCreated }: Props) {
  const { t } = useSettings();
  const id = useId();
  const { carId, carName } = useCarParams();
  const missingName = !draft.name.trim();
  const disabledReason = busy ? t('Saving changes…')
    : blockedReason || (!live?.fresh ? t('Waiting for progressing telemetry') : missingName ? t('Enter a Road event name to create baseline A.') : '');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!live?.fresh || !live.identity || missingName) return;
    const work = await onCreate({ identity: live.identity, carName: String(live.identity.ordinal) === carId && carName ? carName : 'Car #' + live.identity.ordinal,
      configuration: draft.configuration.trim() || 'unknown', gameBuild: draft.gameBuild.trim() || 'unknown', event: { name: draft.name.trim(), format: draft.format,
        conditions: draft.conditions.trim() || 'unknown', driverAssists: draft.assists.trim() || 'unknown' } });
    if (work) onCreated(work.id);
  };
  return <section className="glass-panel p-4" aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`} className="h5">{t('Improve the current Road setup')}</h2>
    <p>{t('Save the current calculated setup and measured engine inputs as baseline A. Confirm the event and apply the listed values in game before recording.')}</p>
    <form onSubmit={submit} className="d-flex flex-column gap-3">
      <div>{t('Measured car')}: {live?.identity ? '#' + live.identity.ordinal + ' · PI ' + live.identity.performanceIndex : t('Unknown')}
        <span className={`badge ${live?.fresh ? 'text-bg-success' : 'text-bg-secondary'} ms-2`} role="status" aria-live="polite">{t(live?.fresh ? 'Live telemetry' : 'Waiting for progressing telemetry')}</span></div>
      <div className="row g-3">
        <label className="col-md-8 form-label mb-0">{t('Road event name')}<span className="text-danger-emphasis ms-1" aria-hidden="true">*</span><span className="visually-hidden"> ({t('Required')})</span><input className="form-control mt-1" value={draft.name} onChange={e => onDraftChange({ ...draft, name: e.target.value })} required aria-required="true" maxLength={160} /></label>
        <label className="col-md-4 form-label mb-0">{t('Event format')}<select className="form-select mt-1" value={draft.format} onChange={e => onDraftChange({ ...draft, format: e.target.value as RoadPrepareDraft['format'] })}><option value="circuit">{t('Circuit')}</option><option value="sprint">{t('Sprint')}</option></select></label>
      </div>
      <details><summary>{t('Conditions and configuration notes (optional)')}</summary>
        <p className="small text-body-secondary mt-2">{t('Telemetry cannot identify weather, installed tires or driver assists. Unknown notes stay unknown.')}</p>
        <div className="row g-3">
          <label className="col-md-4 form-label mb-0">{t('Configuration note')}<input className="form-control mt-1" maxLength={160} value={draft.configuration} onChange={e => onDraftChange({ ...draft, configuration: e.target.value })} /></label>
          <label className="col-md-4 form-label mb-0">{t('Game build')}<input className="form-control mt-1" maxLength={160} value={draft.gameBuild} onChange={e => onDraftChange({ ...draft, gameBuild: e.target.value })} /></label>
          <label className="col-md-4 form-label mb-0">{t('Event conditions')}<input className="form-control mt-1" maxLength={160} value={draft.conditions} onChange={e => onDraftChange({ ...draft, conditions: e.target.value })} /></label>
          <label className="col-md-4 form-label mb-0">{t('Driver and assists')}<input className="form-control mt-1" maxLength={160} value={draft.assists} onChange={e => onDraftChange({ ...draft, assists: e.target.value })} /></label>
        </div>
      </details>
      <div className="d-flex flex-wrap align-items-center gap-3">
        <span className="d-inline-flex" style={disabledReason ? { cursor: 'not-allowed' } : undefined} title={disabledReason || undefined}>
          <button type="submit" className="btn btn-primary d-inline-flex align-items-center gap-2" disabled={Boolean(disabledReason)} aria-busy={busy} aria-describedby={disabledReason ? `${id}-disabled-hint` : undefined} style={disabledReason ? { pointerEvents: 'none' } : undefined}>
            {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
            {t(busy ? 'Saving changes…' : 'Create baseline A')}
          </button>
        </span>
        {disabledReason && <span id={`${id}-disabled-hint`} className="small text-body-secondary">{disabledReason}</span>}
      </div>
    </form>
  </section>;
}
