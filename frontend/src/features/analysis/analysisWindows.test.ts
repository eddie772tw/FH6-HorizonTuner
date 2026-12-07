import { describe, expect, it } from "vitest";
import type { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { matchLapCheckpoints } from "./analysisWindows";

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
