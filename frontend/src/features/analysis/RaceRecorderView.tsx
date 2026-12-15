import { useEffect, useState } from "react";
import { useSettings } from "../../context/SettingsContext";
import { useTelemetryRecorder } from "../../context/TelemetryRecorderContext";
import { useTelemetry } from "../../hooks/useTelemetry";
import { SettingsSwitch } from "../settings/components/SettingsPrimitives";
import AnalysisRouteSection from "./AnalysisRouteSection";
import ManualRecordingToolbar from "./ManualRecordingToolbar";
import { selectedRouteForMode } from "./routeTriggerMath";
import { useCustomRoutes } from "./useCustomRoutes";

export function RaceRecorderView() {
  const { settings, updateSettings, t } = useSettings();
  const { data: liveTelemetry } = useTelemetry();
  const {
    isRecording, recordingCount, recordingSeconds, manualMode, recordingMode, armed, armedRouteId,
    startManualRecording, stopManualRecording, armRoute, disarmRoute,
    clearCurrentSession, saveCurrentSessionToBackend,
  } = useTelemetryRecorder();
  const {
    routes, selectedRouteId, setSelectedRouteId,
    saveRoute, deleteRoute, importRoutes, exportRoute,
  } = useCustomRoutes();

  const [activeMode, setActiveMode] = useState<"circuit" | "time_trial" | "roaming">("circuit");
  const selectedRoute = selectedRouteForMode(routes, selectedRouteId, activeMode);

  useEffect(() => {
    if (selectedRouteId && !selectedRoute) setSelectedRouteId(null);
  }, [selectedRouteId, selectedRoute, setSelectedRouteId]);

  useEffect(() => {
    if (recordingMode === "circuit" || recordingMode === "time_trial" || recordingMode === "roaming") {
      setActiveMode(recordingMode);
    }
  }, [recordingMode]);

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

  return (
    <div className="analysis-view">
      <div className="card p-3 mb-3">
        <SettingsSwitch id="chk-race-rec" label={t("Automatically record races")}
          description={t("Record suspension and grip data during races or driving for post-race analysis.")}
          checked={settings.race_recording}
          onChange={event => void updateSettings({ race_recording: event.target.checked })} />
      </div>
      <ManualRecordingToolbar
        mode={activeMode}
        onModeChange={setActiveMode}
        isRecording={isRecording}
        recordingCount={recordingCount}
        recordingSeconds={recordingSeconds}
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
}
