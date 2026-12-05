import type { TuningMeasurementState } from '../../domain/tuning/types';
import type { CompanionCommand } from './companionProtocol';
import { useSettings } from '../../context/SettingsContext';
import { guidanceText } from '../tuning/measurementGuidance';

export const MEASUREMENT_PHASE_LABELS: Record<string, string> = {
  idle: 'Idle', collecting: 'Collecting', paused: 'Paused', complete: 'Completed', invalidated: 'Invalidated',
};

type Props = { measurement: { phase: string; sampleCount: number; state: TuningMeasurementState | null }; disabled: boolean; onCommand: (command: Omit<CompanionCommand, 'id' | 'carId' | 'profileKey'>) => Promise<boolean> };
const n = (value: number | undefined, digits = 1) => value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(digits);
const phaseAllows = (phase: string, action: string) => action === 'start' ? phase === 'idle' : action === 'pause_resume' ? ['collecting', 'paused'].includes(phase) : ['invalidated', 'paused', 'collecting', 'complete'].includes(phase);
export default function CompanionMeasurement({ measurement, disabled, onCommand }: Props) {
  const { t } = useSettings();
  const state = measurement.state;
  const phaseLabel = t(MEASUREMENT_PHASE_LABELS[measurement.phase] ?? measurement.phase);
  const guidanceLabel = state?.guidance ? t(guidanceText[state.guidance] ?? state.guidance) : '—';
  return <div className="companion-panel"><h2>{t('Engine measurement')}</h2><div className="companion-stat-grid"><Stat label={t('Phase')} value={phaseLabel} /><Stat label={t('Samples')} value={String(measurement.sampleCount)} /><Stat label={t('Accepted')} value={state ? n(state.acceptedMs / 1000, 1) : '—'} unit="s" /><Stat label={t('Bins')} value={state ? String(state.bins.length) : '0'} /><Stat label={t('Guidance')} value={guidanceLabel} /><Stat label={t('Peak power')} value={state?.observedPeakPower ? `${n(state.observedPeakPower.value)} W @ ${n(state.observedPeakPower.rpm, 0)} rpm` : '—'} /><Stat label={t('Peak torque')} value={state?.observedPeakTorque ? `${n(state.observedPeakTorque.value)} Nm @ ${n(state.observedPeakTorque.rpm, 0)} rpm` : '—'} /></div><div className="d-flex gap-2 mt-3 flex-wrap"><Action label={t('Start')} disabled={disabled || !phaseAllows(measurement.phase, 'start')} onClick={() => onCommand({ kind: 'measurement', action: 'start' })} /><Action label={t('Pause / resume')} disabled={disabled || !phaseAllows(measurement.phase, 'pause_resume')} onClick={() => onCommand({ kind: 'measurement', action: 'pause_resume' })} /><Action label={t('Restart')} disabled={disabled || !phaseAllows(measurement.phase, 'restart')} onClick={() => onCommand({ kind: 'measurement', action: 'restart' })} /><Action label={t('Finish')} disabled={disabled || measurement.phase !== 'complete'} onClick={() => onCommand({ kind: 'measurement', action: 'finish' })} /></div></div>;
}
function Stat({ label, value, unit = '' }: { label: string; value: string; unit?: string }) { return <div><span className="companion-stat-label">{label}</span><strong>{value}{unit && ` ${unit}`}</strong></div>; }
function Action({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => Promise<boolean> }) { return <button className="btn btn-outline-secondary flex-grow-1" disabled={disabled} onClick={() => void onClick()}>{label}</button>; }
