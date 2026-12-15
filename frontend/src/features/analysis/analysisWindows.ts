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

const MAX_CHECKPOINT_RADIUS_SQ = 30 ** 2;
const MAX_PROGRESS_DELTA = 0.35;
const PASS_GAP_PROGRESS = 0.03;

function lapProgress(points: AnalysisDataPoint[], distances: number[] | null): number[] {
  if (distances) {
    const total = distances[distances.length - 1];
    if (total > 0) return distances.map(distance => distance / total);
  }
  const last = Math.max(1, points.length - 1);
  return points.map((_, index) => index / last);
}

function nearestPosition(
  points: AnalysisDataPoint[],
  comparisonProgress: number[],
  target: Position,
  targetProgress: number,
  minIndex = 0,
): number {
  // Require the comparison trace to pass within 30 m and stay near the target lap progress
  // so repeated passes over the same coordinates do not resolve to the wrong half of a lap.
  const passes: Array<{ index: number; distSq: number; progressDiff: number }> = [];
  let passBestIndex = -1;
  let passBestDistSq = MAX_CHECKPOINT_RADIUS_SQ;
  let lastInsideProgress = -1;
  let sawOutside = false;

  for (let i = minIndex; i < points.length; i++) {
    const progress = comparisonProgress[i];
    const progressDiff = Math.abs(progress - targetProgress);
    const pos = position(points[i]);
    const distSq = pos ? (pos.x - target.x) ** 2 + (pos.z - target.z) ** 2 : Infinity;
    if (progressDiff <= MAX_PROGRESS_DELTA && distSq < MAX_CHECKPOINT_RADIUS_SQ) {
      if (passBestIndex !== -1 && sawOutside && progress - lastInsideProgress >= PASS_GAP_PROGRESS) {
        passes.push({
          index: passBestIndex,
          distSq: passBestDistSq,
          progressDiff: Math.abs(comparisonProgress[passBestIndex] - targetProgress),
        });
        passBestIndex = -1;
        passBestDistSq = MAX_CHECKPOINT_RADIUS_SQ;
      }
      sawOutside = false;
      lastInsideProgress = progress;
      if (distSq < passBestDistSq) {
        passBestDistSq = distSq;
        passBestIndex = i;
      }
      continue;
    }
    if (passBestIndex !== -1) sawOutside = true;
  }
  if (passBestIndex !== -1) {
    passes.push({
      index: passBestIndex,
      distSq: passBestDistSq,
      progressDiff: Math.abs(comparisonProgress[passBestIndex] - targetProgress),
    });
  }
  if (passes.length === 0) return -1;
  passes.sort((a, b) => (a.progressDiff - b.progressDiff) || (a.distSq - b.distSq));
  return passes[0].index;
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
  const primaryDistances = lapDistances(primary);
  const comparisonDistances = lapDistances(comparison);
  let first: number;
  let last: number;
  let method: "position" | "distance";
  if (from && to && comparison.some(point => position(point) !== null)) {
    const primaryProgress = lapProgress(primary, primaryDistances);
    const comparisonProgress = lapProgress(comparison, comparisonDistances);
    first = start === 0 ? 0 : nearestPosition(comparison, comparisonProgress, from, primaryProgress[start]);
    last = end === primary.length - 1
      ? comparison.length - 1
      : first >= 0
        ? nearestPosition(comparison, comparisonProgress, to, primaryProgress[end], first + 1)
        : -1;
    method = "position";
  } else {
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
