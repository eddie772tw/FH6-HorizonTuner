// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CarParams } from '../../../context/CarParamsContext';
import { Step1GoalSetup } from './Step1GoalSetup';
import { Step2ChassisTuner } from './Step2ChassisTuner';

const unit = (label: string) => (value: number) => ({ value, label });
vi.mock('../../../context/SettingsContext', () => ({
  useSettings: () => ({
    t: (text: string) => text,
    settings: { units: { weight: 'kg', power: 'hp', torque: 'nm' } },
    convertSpringRate: unit('kgf/mm'), convertSpringRateToKgfmm: (v: number) => v,
    convertHeight: unit('cm'), convertHeightToCm: (v: number) => v,
    convertForce: unit('kgf'), convertForceToKgf: (v: number) => v,
    convertPower: unit('hp'), convertTorque: unit('N·m'), convertTirePressureFromPsi: unit('bar'),
  }),
}));
vi.mock('../TuneSessionProvider', () => ({ useTuneSession: () => ({ result: { chassis: { diff: { centerRear: 65 } } } }) }));

const profile = {
  weight: 1350, weight_distribution: 54, drivetrain: 'AWD', induction: 'Turbo', maxHp: 520, maxTorque: 600,
  maxHpRpm: 7200, maxTorqueRpm: 4800, aeroEfficiency: 0.5, dyno_curve: {},
  adjustability: { gears: 6, gearbox: 'Full', suspension: 'Race', arb: 'Adjustable', aero: 'Fixed', brakes: 'Adjustable', diff: 'Adjustable' },
} as CarParams;
const chassis = { arb: { front: 26, rear: 30 }, springs: { front: 140, rear: 128, heightF: 12, heightR: 13 }, damping: { reboundF: 10, reboundR: 9, bumpF: 6, bumpR: 6 }, diff: { accelF: 35, decelF: 10, accelR: 70, decelR: 25, centerRear: 65 } };
const alignment = { pcF: 28, pcR: 28, targetPhot: 32, seasonBias: -0.5, camber: { front: -1.4, rear: -0.9 }, toe: { front: '0.0', rear: '-0.1' }, caster: 6, hwF: 98, hwR: 103 };

let host: HTMLDivElement, root: Root;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('exposes explicit labels, fieldsets, select skins, card headings, and async button states in Step1GoalSetup', async () => {
  const renderStep1 = (goal: string, saving: boolean, hasCoreParams: boolean) => act(async () => root.render(
    <Step1GoalSetup selectedRaceGoal={goal} setSelectedRaceGoal={vi.fn()} season="Summer" setSeason={vi.fn()}
      carParams={profile} updateParam={vi.fn()} hasCoreParams={hasCoreParams} onOpenUnitSettings={vi.fn()} onProceed={vi.fn(async () => {})} saving={saving} />,
  ));
  await renderStep1('Road', true, false);
  expect(Array.from(host.querySelectorAll('h4')).map(h => h.textContent)).toEqual(['Goal & Environment', 'Core Physics & Drivetrain', 'Suspension & Tires']);
  expect(Array.from(host.querySelectorAll('label')).every(label => Boolean(label.control))).toBe(true);
  expect(host.querySelector('label[for="step1-aeroEfficiency"]')?.textContent).toBe('Aero Efficiency (E)');
  for (const id of ['tuning-goal', 'step1-season', 'step1-drivetrain', 'step1-induction']) {
    expect(host.querySelector<HTMLSelectElement>(`#${id}`)?.style.background).toBe('');
  }
  expect(host.querySelectorAll('.tuning-workflow__grid fieldset > legend').length).toBeGreaterThanOrEqual(6);
  expect(Array.from(host.querySelectorAll('.tuning-workflow__grid span[aria-hidden="true"]')).map(s => s.textContent)).toEqual(['-', '-', '-', '-', '/', 'R', '/', 'R']);
  expect(host.querySelector('button.btn-outline-secondary')?.getAttribute('aria-haspopup')).toBe('dialog');
  const proceed = host.querySelector<HTMLButtonElement>('button.btn-outline-primary')!;
  expect([proceed.getAttribute('aria-busy'), Boolean(proceed.querySelector('.spinner-border[aria-hidden="true"]')), proceed.style.pointerEvents]).toEqual(['true', true, 'none']);
  expect(proceed.parentElement?.getAttribute('title')).toContain('basic vehicle parameters');
  await renderStep1('Drift', false, true);
  expect(Array.from(host.querySelectorAll('label')).every(label => Boolean(label.control))).toBe(true);
  expect(['front', 'rear'].map(a => host.querySelector<HTMLLabelElement>(`label[for="step1-aero_downforce_${a}_auto"]`)?.control?.id)).toEqual(['step1-aero_downforce_front_auto', 'step1-aero_downforce_rear_auto']);
});

it('hardens Step2ChassisTuner empty status, headings, spinner, and dual-theme emphasis tokens', async () => {
  await act(async () => root.render(<Step2ChassisTuner selectedRaceGoal="Road" season="Summer" carParams={null} chassis={null} alignment={null} saveCarParams={vi.fn(async () => {})} />));
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Step 1');
  await act(async () => root.render(<Step2ChassisTuner selectedRaceGoal="Road" season="Summer" carParams={profile} chassis={chassis} alignment={alignment} saveCarParams={vi.fn(async () => {})} saving={true} />));
  expect(Array.from(host.querySelectorAll('h4')).map(h => h.textContent)).toEqual(['Tires & Wheel Alignment', 'Suspension Platform', 'Damping & Differential']);
  const saveBtn = host.querySelector<HTMLButtonElement>('button.btn-outline-primary')!;
  expect([saveBtn.getAttribute('aria-busy'), Boolean(saveBtn.querySelector('.spinner-border[aria-hidden="true"]'))]).toEqual(['true', true]);
  const badges = Array.from(host.querySelectorAll<HTMLSpanElement>('section span')).filter(el => el.style.minWidth === '70px');
  expect(badges.every(el => !el.style.color.includes('var(--primary)') && !el.style.color.includes('var(--bs-warning)') && !el.style.color.includes('var(--bs-success)'))).toBe(true);
  expect(badges.map(el => el.style.color)).toContain('var(--bs-warning-text-emphasis)');
  expect(badges.map(el => el.style.color)).toContain('var(--bs-success-text-emphasis)');
  const splitLabel = Array.from(host.querySelectorAll('span')).find(el => el.textContent === 'Center Rear Split')!;
  expect([splitLabel.classList.contains('text-body'), splitLabel.classList.contains('text-primary')]).toEqual([true, false]);
});
