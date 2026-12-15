// Fixed display knots: 0.8 → 40%, 1.0 → 65%, 1.2 → 90%, 2.0 → rim.
export function tireRadarRadius(magnitude: number): number {
  if (magnitude <= 0.8) return magnitude * 0.5;
  if (magnitude <= 1.2) return 0.4 + (magnitude - 0.8) * 1.25;
  return Math.min(1, 0.9 + (magnitude - 1.2) * 0.125);
}
