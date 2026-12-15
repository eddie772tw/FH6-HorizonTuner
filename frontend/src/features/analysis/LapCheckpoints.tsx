import type { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { AnalysisRangeInputs } from "./AnalysisRangeInputs";
import type { SampleWindow } from "./analysisWindows";
import { finite } from "./analysisWindows";

interface LapCheckpointsProps {
  readonly t: (key: string, params?: Record<string, string | number>) => string;
  readonly points: AnalysisDataPoint[];
  readonly bounds: SampleWindow;
  readonly onChange: (value: SampleWindow | null) => void;
  readonly primary: AnalysisDataPoint[];
  readonly comparison: AnalysisDataPoint[];
  readonly method: "position" | "distance" | null;
  readonly comparing: boolean;
  readonly restricted: boolean;
}

function span(points: AnalysisDataPoint[]) {
  const first = points[0]?.time;
  const last = points[points.length - 1]?.time;
  return finite(first) && finite(last) && last > first ? last - first : null;
}

export function LapCheckpoints({
  t, points, bounds, onChange, primary, comparison, method, comparing, restricted,
}: LapCheckpointsProps) {
  const primarySeconds = span(primary);
  const compareSeconds = span(comparison);
  const delta = primarySeconds !== null && compareSeconds !== null ? compareSeconds - primarySeconds : null;
  return (
    <>
      <AnalysisRangeInputs title={t("Lap checkpoints")} startLabel={t("Start checkpoint")}
        endLabel={t("End checkpoint")} resetLabel={t("Reset checkpoints")}
        points={points} bounds={bounds} onChange={onChange} />
      {restricted && comparing && (
        <p className="small text-body-secondary" role="status">
          {!method ? t("The comparison lap does not cover these checkpoints.")
            : method === "distance" ? t("Checkpoints matched by lap distance.") : t("Checkpoints matched by route position.")}
          {delta !== null && primarySeconds !== null && compareSeconds !== null && (
            <> {t("Section duration: {primary} s vs {comparison} s ({delta} s)", {
              primary: primarySeconds.toFixed(2), comparison: compareSeconds.toFixed(2),
              delta: `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}`,
            })}</>
          )}
        </p>
      )}
    </>
  );
}
