import { describe, expect, it } from 'vitest';
import { tireRadarRadius } from './tireRadarScale';
import { tireRadarRadius as hudRadarRadius } from '../../../hud_overlay/shared/telemetry-cards/utils.js';

// Both surfaces ship independently. Pin their visible scale to the same reference rings.
describe.each([['desktop', tireRadarRadius], ['HUD', hudRadarRadius]] as const)('%s tire radar', (_, radius) => {
  it('aligns the rings and clamps large slides to the rim', () => {
    expect([0, 0.5, 2, 100].map(radius)).toEqual([0, 0.25, 1, 1]);
  });

  it('magnifies the approach to the grip limit and progresses continuously between rings', () => {
    expect(radius(0.25)).toBeCloseTo(0.125);
    expect(radius(0.8)).toBeCloseTo(0.4);
    expect(radius(1)).toBeCloseTo(0.65);
    expect(radius(1.2)).toBeCloseTo(0.9);
    expect(radius(1.1) - radius(1)).toBeCloseTo(radius(1) - radius(0.9));
    for (const boundary of [0.8, 1.2, 2]) {
      expect(radius(boundary - 1e-6)).toBeCloseTo(radius(boundary), 5);
      expect(radius(boundary + 1e-6)).toBeCloseTo(radius(boundary), 5);
    }
  });
});
