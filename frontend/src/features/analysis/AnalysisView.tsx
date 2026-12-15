import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTelemetryRecorder, AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { useSettings } from "../../context/SettingsContext";
import { useAnalysisSessionData } from "./useAnalysisSessionData";
import AnalysisSessionToolbar from "./AnalysisSessionToolbar";
import AnalysisSessionVisuals from "./AnalysisSessionVisuals";
import SessionTrimSummaryCard from "./SessionTrimSummaryCard";
import MotecFieldMappingModal from "./MotecFieldMappingModal";
import { useSessionsState } from "../sessions/SessionsStateProvider";
import { LapCheckpoints } from "./LapCheckpoints";
import { finite, matchLapCheckpoints, type SampleWindow } from "./analysisWindows";
import { calculateFrontendDebrief } from "./sessionDebriefMath";
import type { AnalysisSelection } from "../sessions/sessionSelection";
import { createSessionsIo } from "../sessions/sessionsIo";

const AnalysisView: React.FC<{ onLatestAnalysis: () => void }> = ({ onLatestAnalysis }) => {
  const {
    isRecording, recordingCount,
    currentSessionId, loadedSession, savedSessions,
    fetchSavedSessionsList, loadSessionLaps, exportMoTecCsv, isExporting,
    openInMoTec, downloadMoTecTemplate,
  } = useTelemetryRecorder();
  const {
    state: sessionsState, selectedFilename, selectedSessionId, isSavedSelection,
    selectCurrent, selectSaved, setPrimaryLap, setCompareLap, setMetric,
    beginSelectionOperation, setImportedSession, loadSelectedSession, cancelSessionLoad, refreshCurrent,
  } = useSessionsState();
  const { settings, t } = useSettings();
  const [showRawData, setShowRawData] = useState(false);
  const [exportRawData, setExportRawData] = useState(false);
  const [isChannelMappingOpen, setIsChannelMappingOpen] = useState(false);
  const [motecActionMsg, setMotecActionMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { selection, panel, primaryLap, compareLap, metric: selectedMetric, isLoading } = sessionsState;
  const lapOnly = panel === "lap";
  const [checkpoint, setCheckpoint] = useState<{ selection: AnalysisSelection; lap: number; bounds: SampleWindow } | null>(null);
  const library = useMemo(() => savedSessions.filter(session =>
    !lapOnly || (session.session_id !== currentSessionId
      && session.recording_mode !== "roaming" && (session.total_laps ?? 0) > 0),
  ), [savedSessions, currentSessionId, lapOnly]);
  const eligible = !lapOnly || selection.kind === "local" || library.some(session => session.filename === selectedFilename);

  useEffect(() => {
    if (eligible && selection.kind !== "local") void loadSelectedSession();
    return cancelSessionLoad;
  }, [cancelSessionLoad, eligible, loadSelectedSession, selection]);

  useEffect(() => {
    if (!isRecording) void fetchSavedSessionsList();
  }, [fetchSavedSessionsList, isRecording]);

  useEffect(() => {
    if (lapOnly || selection.kind !== "current") return;
    if (!isRecording) { void refreshCurrent(true); return; }
    const interval = window.setInterval(() => void refreshCurrent(), 4000);
    return () => window.clearInterval(interval);
  }, [isRecording, lapOnly, refreshCurrent, selection.kind]);

  const { sessionPoints, lapsList, sessionMetadata } = useAnalysisSessionData(
    selection, eligible ? selectedSessionId : null, eligible ? loadedSession : null, showRawData, loadSessionLaps,
  );
  const selectableLaps = useMemo(() => lapOnly
    ? lapsList.filter(lap => lap.complete === true || Number(lap.complete) === 1) : lapsList,
  [lapOnly, lapsList]);
  const primary = lapOnly && !selectableLaps.some(lap => lap.lap_number === primaryLap)
    ? selectableLaps[0]?.lap_number ?? 0 : primaryLap;
  const comparison = lapOnly && (compareLap === primary || !selectableLaps.some(lap => lap.lap_number === compareLap))
    ? -1 : compareLap;

  const primaryPoints = useMemo(() => {
    if (lapOnly && (!eligible || !selectableLaps.length)) return [];
    return lapOnly || primary > 0 ? sessionPoints.filter(point => point.LapNumber === primary) : sessionPoints;
  }, [eligible, lapOnly, primary, selectableLaps.length, sessionPoints]);
  const comparePoints = useMemo(() => comparison >= 0
    ? sessionPoints.filter(point => point.LapNumber === comparison) : [], [comparison, sessionPoints]);
  const bounds: SampleWindow = lapOnly && checkpoint?.selection === selection && checkpoint.lap === primary
    && checkpoint.bounds[1] < primaryPoints.length ? checkpoint.bounds : [0, primaryPoints.length - 1];
  const [start, end] = bounds;
  const restricted = start > 0 || end < primaryPoints.length - 1;
  const match = useMemo(() => restricted ? matchLapCheckpoints(primaryPoints, comparePoints, [start, end]) : null,
    [restricted, primaryPoints, comparePoints, start, end]);
  const activeSession = useMemo(() => restricted ? primaryPoints.slice(start, end + 1) : primaryPoints,
    [restricted, primaryPoints, start, end]);
  const compareSessionData = useMemo(() => !restricted ? comparePoints
    : match ? comparePoints.slice(match.bounds[0], match.bounds[1] + 1) : [],
  [comparePoints, match, restricted]);
  const fallbackDebrief = useMemo(() => ({
    ...calculateFrontendDebrief(activeSession),
    valid_laps: lapOnly ? null : lapsList.filter(lap => lap.complete === true || Number(lap.complete) === 1).length,
  }), [activeSession, lapOnly, lapsList]);

  const handleDropdownChange = (f: string) => { if (f === "current") selectCurrent(); else selectSaved(f); };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const op = beginSelectionOperation();
      const res = await createSessionsIo().importMoTeCCsv(file);
      if (res && res.data && res.data.length > 0 && setImportedSession(res.data, op)) {
        // loadedSession is updated via setImportedSession
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const formatTrackCanvasData = useCallback((points: AnalysisDataPoint[]) => {
    const candidates = points.flatMap((p) => {
      if (!finite(p.time) || !finite(p.PositionX) || !finite(p.PositionZ) || !finite(p.SpeedMetersPerSecond)) return [];
      let val: number | null = p.SpeedMetersPerSecond;
      if (selectedMetric === "throttle") val = finite(p.AccelInput) ? p.AccelInput / 255 : null;
      else if (selectedMetric === "brake") val = finite(p.BrakeInput) ? p.BrakeInput / 255 : null;
      else if (selectedMetric === "grip") {
        const slip = (p.TireSlipRatio || []).filter(finite);
        val = slip.length > 0 ? Math.max(...slip.map(Math.abs)) : null;
      } else if (selectedMetric === "suspension") val = finite(p.SuspTravel?.[0]) ? p.SuspTravel[0] : null;
      return finite(val) ? [{ point: p, x: p.PositionX, z: p.PositionZ, value: val }] : [];
    });
    if (candidates.length === 0) return [];
    const metricMax = candidates.reduce((max, candidate) => Math.max(max, candidate.value), 0.1);
    return candidates.map(({ point, x, z, value }) => ({ x, z, val: value / metricMax, raw: point }));
  }, [selectedMetric]);

  const activeCanvasData = useMemo(() => formatTrackCanvasData(activeSession), [activeSession, formatTrackCanvasData]);
  const baseCanvasData = useMemo(() => formatTrackCanvasData(lapOnly ? primaryPoints : sessionPoints), [lapOnly, primaryPoints, sessionPoints, formatTrackCanvasData]);

  return (
    <div className="analysis-view">
      <SessionTrimSummaryCard
        metadata={sessionMetadata}
        showRawData={showRawData}
        onToggleRawData={setShowRawData}
        exportRawData={exportRawData}
        onToggleExportRawData={setExportRawData}
        t={t}
      />
      <AnalysisSessionToolbar
        lapOnly={lapOnly}
        nativeMotecEnabled={settings?.motec_native_enabled}
        onLatestAnalysis={onLatestAnalysis}
        t={t}
        isRecording={!lapOnly && isRecording}
        recordingCount={recordingCount}
        activeSessionLength={activeSession.length}
        selectedFilename={eligible ? selectedFilename : ""}
        savedSessions={library}
        lapsList={selectableLaps}
        primaryLap={primary}
        compareLap={comparison}
        isSavedSelection={eligible && isSavedSelection}
        motecActionMsg={motecActionMsg}
        isExporting={isExporting}
        fileInputRef={fileInputRef}
        onSelectSession={handleDropdownChange}
        onSelectPrimaryLap={setPrimaryLap}
        onSelectCompareLap={setCompareLap}
        onOpenInMoTec={async (format = "ld") => {
          if (!eligible || selection.kind === "local") return;
          const sid = selectedSessionId === "current" ? (currentSessionId || (savedSessions[0]?.session_id ?? "current")) : (selectedSessionId || "current");
          const res = await openInMoTec(sid, format);
          setMotecActionMsg(res.message);
          setTimeout(() => setMotecActionMsg(null), 4000);
        }}
        onExportMoTec={(format = "ld") => { if (eligible && selection.kind !== "local") exportMoTecCsv(selectedFilename, exportRawData, format); }}
        onImportFile={handleFileUpload}
        onOpenImport={() => fileInputRef.current?.click()}
        onDownloadTemplate={downloadMoTecTemplate}
        onOpenChannelMapping={() => setIsChannelMappingOpen(true)}
        onDeleteSession={async () => {
          if (!isSavedSelection || !selectedSessionId) return false;
          const op = beginSelectionOperation();
          const ok = await createSessionsIo().deleteSavedSession(selectedSessionId);
          if (ok) { await fetchSavedSessionsList(); if (op.isCurrent()) selectCurrent(); }
          return ok;
        }}
        onCloseMessage={() => setMotecActionMsg(null)}
      />
      {lapOnly && primaryPoints.length > 1 && (
        <LapCheckpoints t={t} points={primaryPoints} bounds={bounds} primary={activeSession}
          comparison={compareSessionData} method={match?.method ?? null} comparing={comparison >= 0}
          restricted={restricted}
          onChange={value => setCheckpoint(value && { selection, lap: primary, bounds: value })} />
      )}
      <AnalysisSessionVisuals
        lapOnly={lapOnly}
        emptyMessage={lapOnly ? t("Select a recording with completed laps.") : undefined}
        t={t}
        isLoading={eligible && isLoading}
        activeSession={activeSession}
        activeCanvasData={activeCanvasData}
        baseCanvasData={baseCanvasData}
        compareSessionData={compareSessionData}
        fallbackDebrief={fallbackDebrief}
        selectedMetric={selectedMetric}
        primaryLap={primary}
        compareLap={comparison}
        isRecording={isRecording}
        isSavedSession={selection.kind === "saved" || selection.kind === "latest"}
        onSelectMetric={setMetric}
      />
      <MotecFieldMappingModal
        nativeMotecEnabled={settings?.motec_native_enabled}
        isOpen={isChannelMappingOpen}
        onClose={() => setIsChannelMappingOpen(false)}
        onDownloadTemplate={downloadMoTecTemplate}
        t={t}
      />
    </div>
  );
};

export default AnalysisView;
