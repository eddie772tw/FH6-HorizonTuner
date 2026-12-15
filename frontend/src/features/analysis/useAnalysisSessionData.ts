import { useEffect, useMemo, useState } from "react";
import type { AnalysisDataPoint, LapSummary } from "../../context/TelemetryRecorderContext";
import { calculateLapsFromPoints, filterTrimmedPoints, type ValidLapWindow } from "./routeTriggerMath";
import { backendFetch } from "../../services/backend";
import type { AnalysisSelection } from "../sessions/sessionSelection";
import { finite } from "./analysisWindows";

interface SessionDetails {
  readonly selection: AnalysisSelection;
  readonly laps: LapSummary[];
  readonly metadata: Record<string, unknown> | null;
}

const emptyLaps: LapSummary[] = [];
const emptyPoints: AnalysisDataPoint[] = [];

export function useAnalysisSessionData(
  selection: AnalysisSelection,
  selectedSessionId: string | null,
  loadedSession: AnalysisDataPoint[] | null,
  showRawData: boolean,
  loadSessionLaps: (id: string) => Promise<LapSummary[]>,
) {
  const [details, setDetails] = useState<SessionDetails | null>(null);

  useEffect(() => {
    if (!selectedSessionId) return;
    const controller = new AbortController();
    const path = `/api/analysis/sessions/${encodeURIComponent(selectedSessionId)}/metadata`;
    void Promise.all([
      loadSessionLaps(selectedSessionId),
      backendFetch(path, { signal: controller.signal })
        .then(response => response.ok ? response.json() as Promise<Record<string, unknown> | null> : null)
        .catch(() => null),
    ]).then(([laps, metadata]) => {
      if (!controller.signal.aborted) setDetails({ selection, laps, metadata });
    });
    return () => controller.abort();
  }, [loadSessionLaps, selectedSessionId, selection]);

  const sessionMetadata = details?.selection === selection ? details.metadata : null;
  const localLaps = useMemo(() => {
    if (selection.kind !== "local" || !loadedSession) return emptyLaps;
    return calculateLapsFromPoints(loadedSession.filter(point => Number.isSafeInteger(point.LapNumber)));
  }, [loadedSession, selection.kind]);
  const lapsList = selection.kind === "local" ? localLaps
    : details?.selection === selection ? details.laps : emptyLaps;
  const sessionPoints = useMemo(() => {
    const points = loadedSession ?? emptyPoints;
    const trim = sessionMetadata?.trim_analysis as {
      valid_start_time?: number; valid_end_time?: number;
      trimmed_sample_count?: number; valid_lap_windows?: ValidLapWindow[];
    } | undefined;
    return !showRawData && trim && finite(trim.valid_start_time) && finite(trim.valid_end_time)
      ? filterTrimmedPoints(points, trim.valid_start_time, trim.valid_end_time, trim.trimmed_sample_count, trim.valid_lap_windows)
      : points;
  }, [loadedSession, sessionMetadata, showRawData]);

  return { sessionPoints, lapsList, sessionMetadata };
}
