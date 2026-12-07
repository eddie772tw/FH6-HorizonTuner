import type { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";

export type SampleWindow = readonly [start: number, end: number];
type Position = { x: number; z: number };

export function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function position(point: AnalysisDataPoint): Position | null {
  return finite(point.PositionX) && finite(point.PositionZ)
    ? { x: point.PositionX, z: point.PositionZ } : null;
}

function nearestPosition(points: AnalysisDataPoint[], target: Position): number {
  // Require the comparison trace to pass within 30 m of each checkpoint.
  let best = 30 ** 2;
  let index = -1;
  points.forEach((point, i) => {
    const pos = position(point);
    if (!pos) return;
    const distance = (pos.x - target.x) ** 2 + (pos.z - target.z) ** 2;
    if (distance < best) {
      best = distance;
      index = i;
    }
  });
  return index;
}

/** Accept cumulative distance or a distance channel already zero-based within the lap. */
export function lapDistances(points: AnalysisDataPoint[]): number[] | null {
  const distanceOf = (point: AnalysisDataPoint | undefined) => point?.lap_distance ?? point?.DistanceTraveled;
  const origin = distanceOf(points[0]);
  if (!finite(origin)) return null;
  const distances: number[] = [];
  let previous = origin;
  for (const point of points) {
    const distance = distanceOf(point);
    if (!finite(distance) || distance < previous) return null;
    distances.push(distance - origin);
    previous = distance;
  }
  return previous > origin ? distances : null;
}

function nearestDistance(distances: number[], target: number): number {
  if (target > distances[distances.length - 1]) return -1;
  let nearest = 0;
  for (let i = 1; i < distances.length; i++) {
    if (Math.abs(distances[i] - target) < Math.abs(distances[nearest] - target)) nearest = i;
  }
  return nearest;
}

export function matchLapCheckpoints(
  primary: AnalysisDataPoint[], comparison: AnalysisDataPoint[], [start, end]: SampleWindow,
): { bounds: SampleWindow; method: "position" | "distance" } | null {
  if (start < 0 || start >= end || end >= primary.length || comparison.length < 2) return null;
  const from = position(primary[start]);
  const to = position(primary[end]);
  let first: number;
  let last: number;
  let method: "position" | "distance";
  if (from && to && comparison.some(point => position(point) !== null)) {
    first = start === 0 ? 0 : nearestPosition(comparison, from);
    last = end === primary.length - 1 ? comparison.length - 1 : nearestPosition(comparison, to);
    method = "position";
  } else {
    const primaryDistances = lapDistances(primary);
    const comparisonDistances = lapDistances(comparison);
    if (!primaryDistances || !comparisonDistances) return null;
    first = start === 0 ? 0 : nearestDistance(comparisonDistances, primaryDistances[start]);
    last = end === primary.length - 1 ? comparison.length - 1 : nearestDistance(comparisonDistances, primaryDistances[end]);
    method = "distance";
  }
  return first >= 0 && last > first && hasContinuousTime(primary, [start, end])
    && hasContinuousTime(comparison, [first, last]) ? { bounds: [first, last], method } : null;
}

export function hasContinuousTime(points: AnalysisDataPoint[], [first, last]: SampleWindow): boolean {
  for (let index = first; index < last; index++) {
    const current = points[index]?.time;
    const next = points[index + 1]?.time;
    if (!finite(current) || !finite(next) || next < current || next - current > 3) return false;
  }
  return true;
}

export function nearestRatioIndex(ratios: number[], target: number): number {
  let lower = 0;
  let upper = ratios.length - 1;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (ratios[middle] < target) lower = middle + 1;
    else upper = middle;
  }
  return lower > 0 && target - ratios[lower - 1] < ratios[lower] - target ? lower - 1 : lower;
}

export type TimeWindow = readonly [start: number, end: number];

export function recordingTimeBounds(points: AnalysisDataPoint[]): TimeWindow | null {
  let start = Infinity;
  let end = -Infinity;
  for (const point of points) {
    if (!finite(point.time)) continue;
    start = Math.min(start, point.time);
    end = Math.max(end, point.time);
  }
  return start < end ? [start, end] : null;
}

export function pointsWithinTime(points: AnalysisDataPoint[], bounds: TimeWindow | null): AnalysisDataPoint[] {
  if (!bounds) return points;
  const [start, end] = bounds;
  return points.filter(({ time }) => finite(time) && time >= start && time <= end);
}
