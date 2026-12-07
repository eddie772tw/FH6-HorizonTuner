import { describe, expect, it } from "vitest";
import type { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { matchLapCheckpoints, pointsWithinTime, recordingTimeBounds } from "./analysisWindows";

function trace(coordinates: number[], withPosition = true, timeScale = 1): AnalysisDataPoint[] {
  return coordinates.map((distance, index) => ({
    time: index * timeScale,
    PositionX: withPosition ? distance : null,
    PositionZ: withPosition ? 0 : null,
    lap_distance: distance,
  } as AnalysisDataPoint));
}

describe("lap checkpoints", () => {
  it("locates the same route segment across different sample positions", () => {
    expect(matchLapCheckpoints(trace([0, 100, 200, 300]), trace([0, 40, 99, 160, 201, 300]), [1, 2]))
      .toEqual({ bounds: [2, 4], method: "position" });
  });

  it("matches lap distance when the import has no track coordinates", () => {
    expect(matchLapCheckpoints(trace([0, 100, 200, 300], false), trace([400, 450, 500, 600, 700], false), [1, 2]))
      .toEqual({ bounds: [2, 3], method: "distance" });
  });

  it("rejects unmatched checkpoints and discontinuous timing", () => {
    const primary = trace([0, 100, 200, 300]);
    expect(matchLapCheckpoints(primary, trace([0, 50, 150, 300]), [1, 2])).toBeNull();
    expect(matchLapCheckpoints(primary, trace([0, 100, 200, 300], true, 4), [1, 2])).toBeNull();
  });
});

describe("full-run time windows", () => {
  it("includes samples on both boundaries across lap changes and omits the rest", () => {
    const points = trace([0, 100, 200, 300, 400]).map((point, index) => ({
      ...point, LapNumber: index < 2 ? 1 : 2,
    }));
    expect(recordingTimeBounds(points)).toEqual([0, 4]);
    expect(pointsWithinTime(points, [1, 2])).toEqual(points.slice(1, 3));
    expect(pointsWithinTime(points, [1.2, 1.8])).toEqual([]);
    expect(pointsWithinTime(points, null)).toBe(points);
  });
});
