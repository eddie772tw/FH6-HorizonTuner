import React from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { CarParams } from '../../../context/CarParamsContext';
import type { ChassisTuningResult, StaticTireAlignResult, Season } from '../../../domain/tuning/types';

const RACE_GOAL_LABELS: Readonly<Record<string, string>> = {
  Road: 'Road / Circuit',
  Drift: 'Drift',
  Rally: 'Rally / Off-Road',
  Drag: 'Drag',
};

interface Step2ChassisTunerProps {
  selectedRaceGoal: string;
  season: Season;
  carParams: CarParams | null;
  chassis: ChassisTuningResult | null;
  alignment: StaticTireAlignResult | null;
  saveCarParams: () => Promise<void>;
  saving?: boolean;
}

export const Step2ChassisTuner: React.FC<Step2ChassisTunerProps> = ({
  selectedRaceGoal,
  season,
  carParams,
  chassis,
  alignment,
  saveCarParams,
  saving = false,
}) => {
  const {
    settings,
    convertSpringRate,
    convertHeight,
    convertTirePressureFromPsi,
    t,
  } = useSettings();

  if (!carParams || !chassis || !alignment) {
    return (
      <div className="glass-panel p-4 text-center text-body-secondary" role="status">
        {t('Please define basic vehicle parameters in Step 1 first.')}
      </div>
    );
  }

  const { arb, springs, damping, diff } = chassis;
  const drivetrain = carParams.drivetrain || 'RWD';
  const drivetrainLabel = t(drivetrain);
  const goalLabel = t(RACE_GOAL_LABELS[selectedRaceGoal] ?? selectedRaceGoal);
  const seasonLabel = t(season);
  const weightValue = settings.units.weight === 'lbs'
    ? Math.round(carParams.weight * 2.20462)
    : Math.round(carParams.weight);

  // Tire Pressure Formatting
  const pcFFormatted = convertTirePressureFromPsi(alignment.pcF);
  const pcRFormatted = convertTirePressureFromPsi(alignment.pcR);
  const targetHotFormatted = convertTirePressureFromPsi(alignment.targetPhot);
  const seasonBiasFormatted = convertTirePressureFromPsi(alignment.seasonBias);

  // Springs and Height Formatting
  const springFrontFormatted = convertSpringRate(springs.front);
  const springRearFormatted = convertSpringRate(springs.rear);
  const heightFrontFormatted = convertHeight(springs.heightF);
  const heightRearFormatted = convertHeight(springs.heightR);

  const valueBadgeStyle: React.CSSProperties = {
    background: 'var(--surface-2)',
    border: '1px solid var(--glass-border)',
    color: 'var(--bs-primary-text-emphasis)',
    fontWeight: 700,
    fontSize: '0.9rem',
    padding: '0.3rem 0.6rem',
    borderRadius: '4px',
    textAlign: 'right',
    minWidth: '70px',
    marginLeft: '0.5rem',
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Top Header Banner */}
      <div className="workspace-section d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <div>
          <h3 className="workspace-section-heading mb-1">
            {t('Step 2: Chassis, suspension & tire recommendations')}
          </h3>
          <span className="text-body-secondary fs-7">
            {t('Calculated for {goal} profile · {weight} {unit} ({frontPercent}% front) {drivetrain} · Season: {season}', {
              goal: goalLabel,
              weight: weightValue,
              unit: settings.units.weight,
              frontPercent: carParams.weight_distribution,
              drivetrain: drivetrainLabel,
              season: seasonLabel,
            })}
          </span>
        </div>

        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            disabled={saving}
            aria-busy={saving}
            onClick={() => void saveCarParams()}
            className="btn btn-outline-primary btn-sm fw-bold px-3"
          >
            {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
            {t(saving ? 'Saving vehicle parameters…' : 'Save vehicle parameters')}
          </button>
        </div>
      </div>

      {/* Three-Column Unified Layout */}
      <div
        className="tuning-workflow__grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: '1.25rem',
          alignItems: 'stretch',
        }}
      >
        {/* Column 1: Tires & Wheel Alignment */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Tires & Wheel Alignment')}</h4>
          </div>

          {/* Tire Pressures */}
          <div className="d-flex flex-column gap-2">
            <div className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
              {t('Tire Pressures')}
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front Cold Pressure')}</span>
              <span style={valueBadgeStyle}>
                {pcFFormatted.value.toFixed(2)} {pcFFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear Cold Pressure')}</span>
              <span style={valueBadgeStyle}>
                {pcRFormatted.value.toFixed(2)} {pcRFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Target Hot Pressure')}</span>
              <span style={{ ...valueBadgeStyle, color: 'var(--bs-success-text-emphasis)' }}>
                {targetHotFormatted.value.toFixed(1)} {targetHotFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Season Pressure Bias')}</span>
              <span style={{ ...valueBadgeStyle, color: 'var(--bs-warning-text-emphasis)' }}>
                {seasonBiasFormatted.value >= 0 ? '+' : ''}
                {seasonBiasFormatted.value.toFixed(2)} {seasonBiasFormatted.label}
              </span>
            </div>
          </div>

          <hr className="my-1 opacity-25" />

          {/* Alignment Geometry */}
          <div className="d-flex flex-column gap-2">
            <div className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
              {t('Wheel Alignment')}
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Camber (Front / Rear)')}</span>
              <span style={valueBadgeStyle}>
                {alignment.camber.front}° / {alignment.camber.rear}°
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Toe (Front / Rear)')}</span>
              <span style={valueBadgeStyle}>
                {alignment.toe.front}° / {alignment.toe.rear}°
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Caster Angle')}</span>
              <span style={valueBadgeStyle}>{alignment.caster}°</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Sidewall (Front / Rear)')}</span>
              <span className="text-body-secondary fs-8">
                {alignment.hwF} mm / {alignment.hwR} mm
              </span>
            </div>
          </div>

        </section>

        {/* Column 2: Suspension Platform */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Suspension Platform')}</h4>
            <span className="badge text-bg-secondary">{t('ARB & Springs')}</span>
          </div>

          {/* Anti-Roll Bars */}
          <div className="d-flex flex-column gap-2">
            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
                {t('Anti-Roll Bars (ARB)')}
              </span>
              <span className="fs-8 text-body-secondary">1.0 - 65.0</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front ARB')}</span>
              <span style={valueBadgeStyle}>{arb.front.toFixed(1)}</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear ARB')}</span>
              <span style={valueBadgeStyle}>{arb.rear.toFixed(1)}</span>
            </div>

          </div>

          <hr className="my-1 opacity-25" />

          {/* Springs and Ride Height */}
          <div className="d-flex flex-column gap-2">
            <div className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
              {t('Springs & Ride Height')}
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front Spring')}</span>
              <span style={valueBadgeStyle}>
                {springFrontFormatted.value.toFixed(1)} {springFrontFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear Spring')}</span>
              <span style={valueBadgeStyle}>
                {springRearFormatted.value.toFixed(1)} {springRearFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front Ride Height')}</span>
              <span style={valueBadgeStyle}>
                {heightFrontFormatted.value.toFixed(1)} {heightFrontFormatted.label}
              </span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear Ride Height')}</span>
              <span style={valueBadgeStyle}>
                {heightRearFormatted.value.toFixed(1)} {heightRearFormatted.label}
              </span>
            </div>
          </div>

        </section>

        {/* Column 3: Damping & Differential */}
        <section className="glass-panel p-3 d-flex flex-column gap-3">
          <div className="workspace-panel-header border-bottom pb-2 d-flex justify-content-between align-items-center gap-2 flex-wrap">
            <h4 className="workspace-section-heading fw-bold fs-6 mb-0">{t('Damping & Differential')}</h4>
            <span className="badge text-bg-warning">{drivetrainLabel}</span>
          </div>

          {/* Damping System */}
          <div className="d-flex flex-column gap-2">
            <div className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
              {t('Damping System')}
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front Rebound Damping')}</span>
              <span style={valueBadgeStyle}>{damping.reboundF.toFixed(1)}</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear Rebound Damping')}</span>
              <span style={valueBadgeStyle}>{damping.reboundR.toFixed(1)}</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Front Bump Damping')}</span>
              <span style={valueBadgeStyle}>{damping.bumpF.toFixed(1)}</span>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <span className="text-body-secondary fs-7">{t('Rear Bump Damping')}</span>
              <span style={valueBadgeStyle}>{damping.bumpR.toFixed(1)}</span>
            </div>
          </div>

          <hr className="my-1 opacity-25" />

          {/* Differential */}
          <div className="d-flex flex-column gap-2">
            <div className="text-body-secondary fs-8 fw-bold text-uppercase" style={{ letterSpacing: '0.5px' }}>
              {t('Differential & Power Split')}
            </div>

            {(drivetrain === 'FWD' || drivetrain === 'AWD') && (
              <>
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-body-secondary fs-7">{t('Front Accel Lock')}</span>
                  <span style={valueBadgeStyle}>{diff.accelF}%</span>
                </div>
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-body-secondary fs-7">{t('Front Decel Lock')}</span>
                  <span style={valueBadgeStyle}>{diff.decelF}%</span>
                </div>
              </>
            )}

            {(drivetrain === 'RWD' || drivetrain === 'AWD') && (
              <>
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-body-secondary fs-7">{t('Rear Accel Lock')}</span>
                  <span style={valueBadgeStyle}>{diff.accelR}%</span>
                </div>
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-body-secondary fs-7">{t('Rear Decel Lock')}</span>
                  <span style={valueBadgeStyle}>{diff.decelR}%</span>
                </div>
              </>
            )}

            {drivetrain === 'AWD' && (
              <div className="d-flex justify-content-between align-items-center pt-1">
                <span className="text-body fw-semibold fs-7">{t('Center Rear Split')}</span>
                <span style={valueBadgeStyle}>
                  {t('{percent}% Rear', { percent: diff.centerRear })}
                </span>
              </div>
            )}
          </div>

        </section>
      </div>
    </div>
  );
};
