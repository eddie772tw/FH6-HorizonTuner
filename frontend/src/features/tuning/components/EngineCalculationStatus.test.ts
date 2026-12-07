import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { EngineCalculationStatus } from './EngineCalculationStatus';
import type { EngineCalculationSummary } from "../../../domain/tuning/types";

const ready: EngineCalculationSummary = { analysisVersion: 'engine-loaded-sweep/v4',
  observationId: 'test', status: 'ready', reason: 'ready', acceptedMs: 7000,
  peakPower: { rpm: 3984, value: 53600 }, peakTorque: { rpm: 2392, value: 158.8 } };
const interpolate = (key: string, params?: Record<string, string | number>) =>
  params ? Object.entries(params).reduce((text, [k, v]) => text.replace(`{${k}}`, () => String(v)), key) : key;
const render = (calculation: EngineCalculationSummary | null, unsupported = false) =>
  renderToStaticMarkup(createElement(EngineCalculationStatus, { calculation, hasObservation: true,
    gearing: unsupported ? { finalDrive: 0, gears: [], unsupported: true } : null, t: interpolate }));

describe('engine analysis status', () => {
  it('never labels a missing capture or legacy peak as calculation-ready', () => {
    expect(render(null)).toContain('loading or unavailable');
    expect(render({ ...ready, status: 'unavailable', reason: 'capture-unavailable' })).toContain('history remains readable');
  });
  it('shows the actionable reason without hiding the original observation', () => {
    const highRpm = render({ ...ready, status: 'collecting', reason: 'rpm-coverage-high' });
    expect(highRpm).toContain('displayed powerband alone is not proof');
    expect(highRpm).toContain('export the collected frames instead of extending the run');
    expect(render({ ...ready, status: 'collecting', reason: 'duration-insufficient' })).toContain('More clean acceleration data');
  });
  it('distinguishes analysis-ready from an infeasible solver result', () => {
    const output = render(ready);
    expect(output).toContain('Peak power 3984 RPM / Peak torque 2392 RPM');
    expect(render(ready, true)).toContain('no feasible result');
    expect(render(ready, true)).not.toContain('3984 RPM');
  });
});
