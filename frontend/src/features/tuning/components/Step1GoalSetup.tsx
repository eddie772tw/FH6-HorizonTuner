import { TransmissionSetup } from './TransmissionSetup';
import { usesCvt } from '../../../domain/tuning/transmission';
import React from 'react';
import { RoadDrivetrainSetup } from './RoadDrivetrainSetup';
import { useSettings } from '../../../context/SettingsContext';
import { RallyProfileSetup } from './RallyProfileSetup';
import { CarParams } from '../../../context/CarParamsContext';
import { DragGearingSetup } from './DragGearingSetup';
import { DriftGearingSetup } from './DriftGearingSetup';
import type { Season } from '../../../domain/tuning/types';
import { DecimalInput } from '../../../components/common/DecimalInput';
import { OptionalAeroInputs } from './OptionalAeroInputs';
import { EvModeSwitch } from '../../car_params/components/EvModeSwitch';

interface Step1GoalSetupProps {
  measuredEngineInputs?: boolean;
  selectedRaceGoal: string;
  setSelectedRaceGoal: (goal: string) => void;
  season: Season;
  setSeason: (season: Season) => void;
  carParams: CarParams | null;
  updateParam: (field: keyof CarParams, value: any) => void;
  hasCoreParams: boolean;
  onOpenUnitSettings: () => void;
  onProceed: () => Promise<void>;
  proceedBlockedReason?: string;
  saving?: boolean;
}

export const Step1GoalSetup: React.FC<Step1GoalSetupProps> = ({
  measuredEngineInputs = false,
  selectedRaceGoal,
  setSelectedRaceGoal,
  season,
  setSeason,
  carParams,
  updateParam,
  hasCoreParams,
  onOpenUnitSettings,
  onProceed,
  proceedBlockedReason,
  saving = false,
}) => {
  const {
    settings,
    convertSpringRate,
    convertSpringRateToKgfmm,
    convertHeight,
    convertHeightToCm,
    convertForce,
    convertForceToKgf,
    convertPower,
    convertTorque,
    convertTirePressureFromPsi,
    t,
  } = useSettings();

  const displayPower = (hp: number) => convertPower(hp * 745.7);
  const powerToHp = (value: number) =>
    settings.units.power === 'kw'
      ? value / 0.7457
      : settings.units.power === 'ps'
      ? value / 1.01387
      : value;
  const torqueToNm = (value: number) =>
    settings.units.torque === 'lbft' ? value / 0.73756 : value;
  const seasonalPressure = convertTirePressureFromPsi(0.5);

  const isFrontAutoAero = (carParams?.aero_downforce_front ?? 0) <= 0;
  const isRearAutoAero = (carParams?.aero_downforce_rear ?? 0) <= 0;

  const legendStyle: React.CSSProperties = { fontSize: 'inherit', letterSpacing: '0.02em' };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Top Banner Toolbar */}
      <div className="workspace-section d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <div>
          <h3 className="workspace-section-heading mb-1">
            {t('Step 1: Define tuning goals & check parameters')}
          </h3>
        </div>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <button type="button" className="btn btn-outline-secondary btn-sm fw-semibold" aria-haspopup="dialog" onClick={onOpenUnitSettings}>
            {t('Workflow Units')}
          </button>
          <span
            title={proceedBlockedReason || (!hasCoreParams ? t('Please set basic vehicle parameters in Step 1 to proceed.') : undefined)}
            tabIndex={!hasCoreParams || proceedBlockedReason ? 0 : undefined}
            role={!hasCoreParams || proceedBlockedReason ? 'group' : undefined}
            aria-label={proceedBlockedReason || (!hasCoreParams ? t('Please set basic vehicle parameters in Step 1 to proceed.') : undefined)}
            style={{ display: 'inline-flex', cursor: !hasCoreParams || proceedBlockedReason ? 'not-allowed' : 'auto' }}
          >
            <button
              type="button"
              className="btn btn-outline-primary btn-sm fw-bold"
              disabled={saving || !hasCoreParams || Boolean(proceedBlockedReason)}
              aria-busy={saving}
              style={{ pointerEvents: !hasCoreParams || proceedBlockedReason ? 'none' : 'auto' }}
              onClick={() => void onProceed()}
            >
              {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
              {t(saving ? 'Saving vehicle parameters…' : 'Save & Proceed')}
            </button>
          </span>
        </div>
      </div>

      {/* Three-Column Layout */}
      <div
        className="tuning-workflow__grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: '1.25rem',
          alignItems: 'stretch',
        }}
      >
        {/* Column 1: Goal & Environment */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Goal & Environment')}</h4>
            <span className="badge text-bg-primary">{t('Setup Prior')}</span>
          </div>

          <div className="d-flex flex-column gap-2">
            <label htmlFor="tuning-goal" className="text-body-secondary fs-7 fw-semibold">{t('Select Race / Tuning Goal:')}</label>
            <select
              id="tuning-goal"
              disabled={!carParams || saving}
              value={selectedRaceGoal}
              onChange={(e) => setSelectedRaceGoal(e.target.value)}
              className="form-select form-select-sm"
            >
              <option value="Road">{t('Road / Circuit')}</option>
              <option value="Drift">{t('Drift')}</option>
              <option value="Rally">{t('Rally / Off-Road')}</option>
              <option value="Drag">{t('Drag')}</option>
            </select>
            {selectedRaceGoal === 'Drag' && <DragGearingSetup carParams={carParams} updateParam={updateParam} />}
            {selectedRaceGoal === 'Drift' && <DriftGearingSetup profile={carParams} onChange={updateParam} />}
          </div>

          <div className="d-flex flex-column gap-2">
            <label htmlFor="step1-season" className="text-body-secondary fs-7 fw-semibold">{t('Current Season:')}</label>
            <select
              id="step1-season"
              disabled={!carParams || saving}
              value={season}
              onChange={(e) => setSeason(e.target.value as Season)}
              className="form-select form-select-sm"
            >
              <option value="Summer">{t('Summer')} (-{seasonalPressure.value.toFixed(2)} {seasonalPressure.label})</option>
              <option value="Autumn">{t('Autumn')} (-{seasonalPressure.value.toFixed(2)} {seasonalPressure.label})</option>
              <option value="Spring">{t('Spring')} (+{seasonalPressure.value.toFixed(2)} {seasonalPressure.label})</option>
              <option value="Winter">{t('Winter')} (+{seasonalPressure.value.toFixed(2)} {seasonalPressure.label})</option>
            </select>
          </div>

          {selectedRaceGoal === 'Rally' && <RallyProfileSetup value={carParams?.rallyProfile} onChange={value => updateParam('rallyProfile', value)} />}

          {selectedRaceGoal === 'Road' && (
            <div className="p-2 rounded border bg-body-tertiary d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-aeroEfficiency" className="fs-7 fw-semibold text-body mb-0">{t('Aero Efficiency (E)')}</label>
              <div style={{ width: '90px' }}>
                <DecimalInput
                  id="step1-aeroEfficiency"
                  aria-label={t('Aero Efficiency (E)')}
                  value={carParams?.aeroEfficiency ?? 0.5}
                  onChange={(val) => updateParam('aeroEfficiency', val ?? 0.5)}
                  precision={2}
                  min={0.1}
                  max={1.0}
                  step={0.05}
                />
              </div>
            </div>
          )}
        </section>

        {/* Column 2: Powertrain & Drivetrain */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Core Physics & Drivetrain')}</h4>
            <span className="badge text-bg-secondary">{t('Vehicle Specs')}</span>
          </div>

          <div className="d-flex flex-column gap-2">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-weight" className="text-body-secondary fs-7 mb-0">{t('Weight')} ({settings.units.weight})</label>
              <div style={{ width: '130px' }}>
                <DecimalInput
                  id="step1-weight"
                  aria-label={`${t('Weight')} (${settings.units.weight})`}
                  value={carParams?.weight ? (settings.units.weight === 'lbs' ? carParams.weight * 2.20462 : carParams.weight) : undefined}
                  onChange={(val) => updateParam('weight', val !== undefined ? (settings.units.weight === 'lbs' ? val / 2.20462 : val) : 0)}
                  precision={0}
                  min={200}
                  max={10000}
                  placeholder={t('e.g. {value}', { value: '1350' })}
                />
              </div>
            </div>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-weight_distribution" className="text-body-secondary fs-7 mb-0">{t('Weight Distribution')} (%)</label>
              <div style={{ width: '130px' }}>
                <DecimalInput
                  id="step1-weight_distribution"
                  aria-label={`${t('Weight Distribution')} (%)`}
                  value={carParams?.weight_distribution}
                  onChange={(val) => updateParam('weight_distribution', val ?? 0)}
                  precision={1}
                  min={1}
                  max={99}
                  placeholder={t('e.g. {value}', { value: '52.0' })}
                />
              </div>
            </div>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-drivetrain" className="text-body-secondary fs-7 mb-0">{t('Drivetrain')}</label>
              <div style={{ width: 'min(100%, 190px)' }}>
                <select
                  id="step1-drivetrain"
                  value={carParams?.drivetrain || 'RWD'}
                  onChange={(e) => updateParam('drivetrain', e.target.value)}
                  className="form-select form-select-sm"
                >
                  <option value="FWD">{t('FWD')}</option>
                  <option value="RWD">{t('RWD')}</option>
                  <option value="AWD">{t('AWD')}</option>
                </select>
              </div>
            </div>

            {selectedRaceGoal === 'Road' && carParams && <RoadDrivetrainSetup profile={carParams}
              onChange={value => updateParam('roadAwdRearPercent', value)} />}

            <EvModeSwitch t={t} checked={carParams?.isElectric === true} onChange={value => updateParam('isElectric', value)} />
            <TransmissionSetup t={t} value={carParams?.transmission} onChange={value => updateParam('transmission', value)} />
            {!carParams?.isElectric && !usesCvt(carParams) && <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-adjustability" className="text-body-secondary fs-7 mb-0">{t('Gears Count')}</label>
              <div style={{ width: '130px' }}>
                <DecimalInput
                  id="step1-adjustability"
                  aria-label={t('Gears Count')}
                  value={carParams?.adjustability?.gears || 6}
                  onChange={(val) => updateParam('adjustability', { ...carParams?.adjustability, gears: val ? Math.round(val) : 6 })}
                  precision={0}
                  step={1}
                  min={4}
                  max={10}
                />
              </div>
            </div>}

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-induction" className="text-body-secondary fs-7 mb-0">{t('Induction Type')}</label>
              <div style={{ width: 'min(100%, 190px)' }}>
                <select
                  id="step1-induction"
                  value={carParams?.induction || 'NA'}
                  onChange={(e) => updateParam('induction', e.target.value)}
                  className="form-select form-select-sm"
                >
                  <option value="NA">{t('Naturally Aspirated (NA)')}</option>
                  <option value="Supercharger">{t('Supercharger')}</option>
                  <option value="Turbo">{t('Single Turbo')}</option>
                  <option value="TwinTurbo">{t('Twin Turbo')}</option>
                </select>
              </div>
            </div>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-maxHp" className="text-body-secondary fs-7 mb-0">{t('Max Power')} ({displayPower(0).label})</label>
              <div style={{ width: '130px' }}>
                <DecimalInput
                  id="step1-maxHp"
                  aria-label={`${t('Max Power')} (${displayPower(0).label})`}
                  value={carParams?.maxHp ? displayPower(carParams.maxHp).value : undefined}
                  onChange={(val) => updateParam('maxHp', val !== undefined ? powerToHp(val) : 0)}
                  precision={0}
                  min={10}
                  max={3000}
                  placeholder={t('e.g. {value}', { value: '450' })}
                />
              </div>
            </div>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-maxTorque" className="text-body-secondary fs-7 mb-0">{t('Max Torque')} ({convertTorque(0).label})</label>
              <div style={{ width: '130px' }}>
                <DecimalInput
                  id="step1-maxTorque"
                  aria-label={`${t('Max Torque')} (${convertTorque(0).label})`}
                  value={carParams?.maxTorque ? convertTorque(carParams.maxTorque).value : undefined}
                  onChange={(val) => updateParam('maxTorque', val !== undefined ? torqueToNm(val) : 0)}
                  precision={0}
                  min={10}
                  max={3000}
                  placeholder={t('e.g. {value}', { value: '520' })}
                />
              </div>
            </div>

            {!measuredEngineInputs && (
              <>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <label htmlFor="step1-maxHpRpm" className="text-body-secondary fs-7 mb-0">{t('Max HP RPM (rpm)')}</label>
                  <div style={{ width: '130px' }}>
                    <DecimalInput
                      id="step1-maxHpRpm"
                      aria-label={t('Max HP RPM (rpm)')}
                      value={carParams?.maxHpRpm || 0}
                      onChange={(val) => updateParam('maxHpRpm', val ? Math.round(val) : 0)}
                      precision={0}
                      step={100}
                    />
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <label htmlFor="step1-maxTorqueRpm" className="text-body-secondary fs-7 mb-0">{t('Max Torque RPM (rpm)')}</label>
                  <div style={{ width: '130px' }}>
                    <DecimalInput
                      id="step1-maxTorqueRpm"
                      aria-label={t('Max Torque RPM (rpm)')}
                      value={carParams?.maxTorqueRpm || 0}
                      onChange={(val) => updateParam('maxTorqueRpm', val ? Math.round(val) : 0)}
                      precision={0}
                      step={100}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

        </section>

        {/* Column 3: Chassis Limits & Tires */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Suspension & Tires')}</h4>

          </div>

          <div className="d-flex flex-column gap-2">
            {/* Front Spring Range */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Front Spring Range')} ({convertSpringRate(1).label})</legend>
              <div className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-spring_front_min"
                    aria-label={`${t('Front Spring Range')} — ${t('Min')} (${convertSpringRate(1).label})`}
                    value={carParams?.spring_front_min != null ? convertSpringRate(carParams.spring_front_min).value : undefined}
                    onChange={(val) => updateParam('spring_front_min', val !== undefined ? convertSpringRateToKgfmm(val) : null)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Min')}
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">-</span>
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-spring_front_max"
                    aria-label={`${t('Front Spring Range')} — ${t('Max')} (${convertSpringRate(1).label})`}
                    value={carParams?.spring_front_max != null ? convertSpringRate(carParams.spring_front_max).value : undefined}
                    onChange={(val) => updateParam('spring_front_max', val !== undefined ? convertSpringRateToKgfmm(val) : null)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Max')}
                  />
                </div>
              </div>
            </fieldset>

            {/* Rear Spring Range */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Rear Spring Range')} ({convertSpringRate(1).label})</legend>
              <div className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-spring_rear_min"
                    aria-label={`${t('Rear Spring Range')} — ${t('Min')} (${convertSpringRate(1).label})`}
                    value={carParams?.spring_rear_min != null ? convertSpringRate(carParams.spring_rear_min).value : undefined}
                    onChange={(val) => updateParam('spring_rear_min', val !== undefined ? convertSpringRateToKgfmm(val) : null)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Min')}
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">-</span>
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-spring_rear_max"
                    aria-label={`${t('Rear Spring Range')} — ${t('Max')} (${convertSpringRate(1).label})`}
                    value={carParams?.spring_rear_max != null ? convertSpringRate(carParams.spring_rear_max).value : undefined}
                    onChange={(val) => updateParam('spring_rear_max', val !== undefined ? convertSpringRateToKgfmm(val) : null)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Max')}
                  />
                </div>
              </div>
            </fieldset>

            {/* Front Height Range */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Front Height Range')} ({convertHeight(1).label})</legend>
              <div className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-height_front_min"
                    aria-label={`${t('Front Height Range')} — ${t('Min')} (${convertHeight(1).label})`}
                    value={carParams?.height_front_min !== undefined ? convertHeight(carParams.height_front_min).value : undefined}
                    onChange={(val) => updateParam('height_front_min', val !== undefined ? convertHeightToCm(val) : undefined)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Min')}
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">-</span>
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-height_front_max"
                    aria-label={`${t('Front Height Range')} — ${t('Max')} (${convertHeight(1).label})`}
                    value={carParams?.height_front_max !== undefined ? convertHeight(carParams.height_front_max).value : undefined}
                    onChange={(val) => updateParam('height_front_max', val !== undefined ? convertHeightToCm(val) : undefined)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Max')}
                  />
                </div>
              </div>
            </fieldset>

            {/* Rear Height Range */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Rear Height Range')} ({convertHeight(1).label})</legend>
              <div className="d-flex align-items-center gap-2">
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-height_rear_min"
                    aria-label={`${t('Rear Height Range')} — ${t('Min')} (${convertHeight(1).label})`}
                    value={carParams?.height_rear_min !== undefined ? convertHeight(carParams.height_rear_min).value : undefined}
                    onChange={(val) => updateParam('height_rear_min', val !== undefined ? convertHeightToCm(val) : undefined)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Min')}
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">-</span>
                <div className="flex-grow-1">
                  <DecimalInput
                    id="step1-height_rear_max"
                    aria-label={`${t('Rear Height Range')} — ${t('Max')} (${convertHeight(1).label})`}
                    value={carParams?.height_rear_max !== undefined ? convertHeight(carParams.height_rear_max).value : undefined}
                    onChange={(val) => updateParam('height_rear_max', val !== undefined ? convertHeightToCm(val) : undefined)}
                    precision={1}
                    min={0.1}
                    placeholder={t('Max')}
                  />
                </div>
              </div>
            </fieldset>

            {['Road', 'Rally'].includes(selectedRaceGoal) ? <OptionalAeroInputs value={carParams} onChange={updateParam} /> : <>
            {/* Downforce */}
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-aero_downforce_front" className="text-body-secondary fs-8 mb-0">{t('Front Downforce')} ({convertForce(0).label})</label>
              <div className="d-flex gap-2 align-items-center">
                <div style={{ width: '90px' }}>
                  <DecimalInput
                    id="step1-aero_downforce_front"
                    aria-label={`${t('Front Downforce')} (${convertForce(0).label})`}
                    disabled={isFrontAutoAero}
                    value={isFrontAutoAero ? 0 : Number(convertForce(carParams?.aero_downforce_front || 0).value.toFixed(1))}
                    onChange={(val) => updateParam('aero_downforce_front', Math.max(0, convertForceToKgf(val || 0)))}
                    precision={1}
                  />
                </div>
                <label htmlFor="step1-aero_downforce_front_auto" className="form-check-label fs-8 text-body-secondary d-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                  <input
                    id="step1-aero_downforce_front_auto"
                    type="checkbox"
                    className="form-check-input mt-0"
                    style={{ cursor: 'pointer' }}
                    aria-label={`${t('Front Downforce')} — ${t('Auto')}`}
                    checked={isFrontAutoAero}
                    onChange={(e) => updateParam('aero_downforce_front', e.target.checked ? null : 50)}
                  />
                  {t('Auto')}
                </label>
              </div>
            </div>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <label htmlFor="step1-aero_downforce_rear" className="text-body-secondary fs-8 mb-0">{t('Rear Downforce')} ({convertForce(0).label})</label>
              <div className="d-flex gap-2 align-items-center">
                <div style={{ width: '90px' }}>
                  <DecimalInput
                    id="step1-aero_downforce_rear"
                    aria-label={`${t('Rear Downforce')} (${convertForce(0).label})`}
                    disabled={isRearAutoAero}
                    value={isRearAutoAero ? 0 : Number(convertForce(carParams?.aero_downforce_rear || 0).value.toFixed(1))}
                    onChange={(val) => updateParam('aero_downforce_rear', Math.max(0, convertForceToKgf(val || 0)))}
                    precision={1}
                  />
                </div>
                <label htmlFor="step1-aero_downforce_rear_auto" className="form-check-label fs-8 text-body-secondary d-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                  <input
                    id="step1-aero_downforce_rear_auto"
                    type="checkbox"
                    className="form-check-input mt-0"
                    style={{ cursor: 'pointer' }}
                    aria-label={`${t('Rear Downforce')} — ${t('Auto')}`}
                    checked={isRearAutoAero}
                    onChange={(e) => updateParam('aero_downforce_rear', e.target.checked ? null : 50)}
                  />
                  {t('Auto')}
                </label>
              </div>
            </div>

            </>}

            {/* Front Tire Specs */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Front Tire (Width mm / % R in)')}</legend>
              <div className="d-flex flex-wrap align-items-center gap-1">
                <div style={{ width: '80px' }}>
                  <DecimalInput
                    id="step1-frontTireWidth"
                    aria-label={t('Front tire width (mm)')}
                    value={carParams?.frontTireWidth || 245}
                    onChange={(val) => updateParam('frontTireWidth', val ? Math.round(val) : 245)}
                    precision={0}
                    placeholder="245"
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">/</span>
                <div style={{ width: '60px' }}>
                  <DecimalInput
                    id="step1-frontTireAspect"
                    aria-label={t('Front tire aspect (%)')}
                    value={carParams?.frontTireAspect || 40}
                    onChange={(val) => updateParam('frontTireAspect', val ? Math.round(val) : 40)}
                    precision={0}
                    placeholder="40"
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">R</span>
                <div style={{ width: '60px' }}>
                  <DecimalInput
                    id="step1-frontTireRim"
                    aria-label={t('Front rim (in)')}
                    value={carParams?.frontTireRim || 18}
                    onChange={(val) => updateParam('frontTireRim', val ? Math.round(val) : 18)}
                    precision={0}
                    placeholder="18"
                  />
                </div>
              </div>
            </fieldset>

            {/* Rear Tire Specs */}
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-body fw-semibold fs-8 mb-1 float-none w-auto px-0" style={legendStyle}>{t('Rear Tire (Width mm / % R in)')}</legend>
              <div className="d-flex flex-wrap align-items-center gap-1">
                <div style={{ width: '80px' }}>
                  <DecimalInput
                    id="step1-rearTireWidth"
                    aria-label={t('Rear tire width (mm)')}
                    value={carParams?.rearTireWidth || 245}
                    onChange={(val) => updateParam('rearTireWidth', val ? Math.round(val) : 245)}
                    precision={0}
                    placeholder="245"
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">/</span>
                <div style={{ width: '60px' }}>
                  <DecimalInput
                    id="step1-rearTireAspect"
                    aria-label={t('Rear tire aspect (%)')}
                    value={carParams?.rearTireAspect || 40}
                    onChange={(val) => updateParam('rearTireAspect', val ? Math.round(val) : 40)}
                    precision={0}
                    placeholder="40"
                  />
                </div>
                <span className="text-body-secondary fs-7" aria-hidden="true">R</span>
                <div style={{ width: '60px' }}>
                  <DecimalInput
                    id="step1-rearTireRim"
                    aria-label={t('Rear rim (in)')}
                    value={carParams?.rearTireRim || 18}
                    onChange={(val) => updateParam('rearTireRim', val ? Math.round(val) : 18)}
                    precision={0}
                    placeholder="18"
                  />
                </div>
              </div>
            </fieldset>

          </div>
        </section>
      </div>
    </div>
  );
};
