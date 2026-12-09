import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTelemetryRecorder, AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { useSettings } from "../../context/SettingsContext";
import { useCustomRoutes } from "./useCustomRoutes";
import { useAnalysisSessionData } from "./useAnalysisSessionData";
import { useTelemetry } from "../../hooks/useTelemetry";
import AnalysisSessionToolbar from "./AnalysisSessionToolbar";
import AnalysisSessionVisuals from "./AnalysisSessionVisuals";
import ManualRecordingToolbar from "./ManualRecordingToolbar";
import AnalysisRouteSection from "./AnalysisRouteSection";
import SessionTrimSummaryCard from "./SessionTrimSummaryCard";
import MotecFieldMappingModal from "./MotecFieldMappingModal";
import { useSessionsState } from "../sessions/SessionsStateProvider";
import { createSessionsIo } from "../sessions/sessionsIo";
import { selectedRouteForMode } from "./routeTriggerMath";

import type { AnalysisPanel } from "../sessions/sessionSelection";

const AnalysisView: React.FC<{ panel: AnalysisPanel; onLatestAnalysis: () => void }> = ({ panel, onLatestAnalysis }) => {
  const {
    isRecording, recordingCount, manualMode, recordingMode, armed, armedRouteId,
    currentSessionId, currentSession, loadedSession, savedSessions,
    fetchSavedSessionsList, loadSessionLaps, exportMoTecCsv, isExporting,
    openInMoTec, downloadMoTecTemplate, fetchSessionDebrief,
    startManualRecording, stopManualRecording, armRoute, disarmRoute,
    clearCurrentSession, saveCurrentSessionToBackend,
  } = useTelemetryRecorder();
  const {
    state: sessionsState, selectedFilename, selectedSessionId, isSavedSelection,
    selectCurrent, selectSaved, setPrimaryLap, setCompareLap, setMetric,
    beginSelectionOperation, setImportedSession, loadPrimaryLap, cancelPrimaryLoad, refreshCurrent,
  } = useSessionsState();
  const { data: liveTelemetry } = useTelemetry();
  const { settings, t } = useSettings();
  const {
    routes, selectedRouteId, setSelectedRouteId,
    saveRoute, deleteRoute, importRoutes, exportRoute,
  } = useCustomRoutes();

  const [activeMode, setActiveMode] = useState<"circuit" | "time_trial" | "roaming">("circuit");
  const [showRawData, setShowRawData] = useState(false);
  const [exportRawData, setExportRawData] = useState(false);
  const [isChannelMappingOpen, setIsChannelMappingOpen] = useState(false);
  const [motecActionMsg, setMotecActionMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { selection, primaryLap, compareLap, metric: selectedMetric, isLoading } = sessionsState;
  const selectedRoute = selectedRouteForMode(routes, selectedRouteId, activeMode);

  useEffect(() => {
    if (selectedRouteId && !selectedRoute) setSelectedRouteId(null);
  }, [selectedRouteId, selectedRoute, setSelectedRouteId]);

  useEffect(() => {
    if (recordingMode === "circuit" || recordingMode === "time_trial" || recordingMode === "roaming") {
      setActiveMode(recordingMode);
    }
  }, [recordingMode]);

  useEffect(() => {
    if (panel !== "recorder" && selection.kind !== "local") void loadPrimaryLap();
    return cancelPrimaryLoad;
  }, [cancelPrimaryLoad, loadPrimaryLap, panel, primaryLap, selection]);

  const {
    activeSession, lapsList, compareSessionData, fullSessionTrackData,
    sessionMetadata, fallbackDebrief,
  } = useAnalysisSessionData({
    enabled: panel !== "recorder",
    selection, selectedSessionId, loadedSession, currentSession,
    primaryLap, compareLap, showRawData, isRecording, currentSessionId,
    loadSessionLaps, fetchSessionDebrief, refreshCurrent,
  });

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

  const handleStartManual = async () => {
    if (activeMode !== "circuit") {
      if (selectedRoute) await armRoute(selectedRoute.route_id, activeMode);
      return;
    }
    const car = liveTelemetry ? {
      ordinal: liveTelemetry.CarOrdinal,
      carClass: liveTelemetry.CarClass,
      pi: liveTelemetry.CarPerformanceIndex,
    } : undefined;
    await startManualRecording(car, activeMode, selectedRoute?.route_id);
  };

  const formatTrackCanvasData = useCallback((points: AnalysisDataPoint[]) => {
    const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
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
  const baseCanvasData = useMemo(() => formatTrackCanvasData(fullSessionTrackData), [fullSessionTrackData, formatTrackCanvasData]);

  if (panel === "recorder") return (
    <div className="analysis-view">
      <ManualRecordingToolbar
        mode={activeMode}
        onModeChange={setActiveMode}
        isRecording={isRecording}
        recordingCount={recordingCount}
        manualMode={manualMode}
        armed={armed}
        onStartManual={handleStartManual}
        canStart={activeMode === "circuit" || Boolean(selectedRoute)}
        onStopManual={() => void stopManualRecording()}
        onClear={() => void clearCurrentSession()}
        onSave={() => void saveCurrentSessionToBackend()}
        t={t}
      />
      <AnalysisRouteSection
        activeMode={activeMode}
        routes={routes}
        selectedRouteId={selectedRouteId}
        isArmed={armed}
        isRecording={isRecording}
        armedRouteId={armedRouteId}
        liveTelemetry={liveTelemetry ?? null}
        onSelectRoute={setSelectedRouteId}
        onSaveRoute={saveRoute}
        onDeleteRoute={deleteRoute}
        onArmRoute={armRoute}
        onDisarmRoute={disarmRoute}
        onImportRoutes={importRoutes}
        onExportRoute={exportRoute}
        t={t}
      />
    </div>
  );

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
        nativeMotecEnabled={settings?.motec_native_enabled}
        onLatestAnalysis={onLatestAnalysis}
        t={t}
        isRecording={isRecording}
        recordingCount={recordingCount}
        activeSessionLength={activeSession.length}
        selectedFilename={selectedFilename}
        savedSessions={savedSessions}
        lapsList={lapsList}
        primaryLap={primaryLap}
        compareLap={compareLap}
        isSavedSelection={isSavedSelection}
        motecActionMsg={motecActionMsg}
        isExporting={isExporting}
        fileInputRef={fileInputRef}
        onSelectSession={handleDropdownChange}
        onSelectPrimaryLap={setPrimaryLap}
        onSelectCompareLap={setCompareLap}
        onOpenInMoTec={async (format = "ld") => {
          if (selection.kind === "local") return;
          const sid = selectedSessionId === "current" ? (currentSessionId || (savedSessions[0]?.session_id ?? "current")) : (selectedSessionId || "current");
          const res = await openInMoTec(sid, format);
          setMotecActionMsg(res.message);
          setTimeout(() => setMotecActionMsg(null), 4000);
        }}
        onExportMoTec={(format = "ld") => { if (selection.kind !== "local") exportMoTecCsv(selectedFilename, exportRawData, format); }}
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
      <AnalysisSessionVisuals
        t={t}
        isLoading={isLoading}
        activeSession={activeSession}
        activeCanvasData={activeCanvasData}
        baseCanvasData={baseCanvasData}
        compareSessionData={compareSessionData}
        fallbackDebrief={fallbackDebrief}
        selectedMetric={selectedMetric}
        primaryLap={primaryLap}
        compareLap={compareLap}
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
