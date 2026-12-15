import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { backendFetch } from "../services/backend";
import { fetchExportBlob } from '../services/fileSave';
import { useFileSave } from '../hooks/useFileSave';
import { SessionDebriefData } from "../features/analysis/sessionDebriefMath";

export interface AnalysisDataPoint {
  time: number | null; // Seconds since recording started
  LapNumber?: number | null;
  CurrentLap?: number | null;
  LastLap?: number | null;
  lap_distance?: number | null;
  DistanceTraveled?: number | null;
  SpeedMetersPerSecond: number | null;
  CurrentEngineRpm: number | null;
  Gear: number | null;
  AccelInput: number | null;
  BrakeInput: number | null;
  AccelerationX: number | null; // Lat G (m/s^2)
  AccelerationZ: number | null; // Lon G (m/s^2)
  SuspTravel: (number | null)[]; // [FL, FR, RL, RR] (0.0 - 1.0)
  TireSlipAngle: (number | null)[]; // [FL, FR, RL, RR] (normalized, unitless)
  TireSlipRatio: (number | null)[]; // [FL, FR, RL, RR]
  TireTemp: (number | null)[]; // [FL, FR, RL, RR] (°F)
  PositionX: number | null;
  PositionY?: number | null;
  PositionZ: number | null;
}

export interface SavedSessionHeader {
  filename: string;
  session_id: string;
  car_name?: string;
  total_laps?: number;
  recording_mode?: string | null;
  best_lap_time?: number;
  total_distance?: number;
  size: number;
  mtime: number;
}

export interface LapSummary {
  lap_number: number;
  lap_time: number | null;
  start_distance: number | null;
  end_distance: number | null;
  max_speed_kmh: number | null;
  avg_speed_kmh: number | null;
  complete?: boolean;
  lap_time_source?: string;
  observed_span?: number | null;
  is_estimated?: boolean;
}

interface TelemetryRecorderContextType {
  isRecording: boolean;
  recordingCount: number;
  recordingSeconds: number;
  manualMode: boolean;
  recordingMode: string;
  armed: boolean;
  armedRouteId: string | null;
  currentSessionId: string | null;
  currentSession: AnalysisDataPoint[];
  loadedSession: AnalysisDataPoint[] | null;
  savedSessions: SavedSessionHeader[];
  setLoadedSession: (data: AnalysisDataPoint[] | null) => void;
  clearCurrentSession: () => Promise<void>;
  saveCurrentSessionToBackend: () => Promise<string | null>;
  startManualRecording: (
    carInfo?: { ordinal?: number; name?: string; carClass?: number; pi?: number },
    mode?: string,
    routeId?: string,
  ) => Promise<string | null>;
  stopManualRecording: () => Promise<boolean>;
  armRoute: (routeId: string, mode: string) => Promise<boolean>;
  disarmRoute: () => Promise<boolean>;
  fetchCurrentSessionData: (lap?: number) => Promise<AnalysisDataPoint[]>;
  fetchSavedSessionsList: () => Promise<void>;
  loadSavedSession: (
    filename: string,
    lap?: number,
  ) => Promise<AnalysisDataPoint[] | null>;
  loadSessionLaps: (filename: string) => Promise<LapSummary[]>;
  deleteSavedSession: (filename: string) => Promise<boolean>;
  exportMoTecCsv: (filename: string, raw?: boolean, format?: "csv" | "ld") => void;
  exportMoTec: (filename: string, raw?: boolean, format?: "csv" | "ld") => void;
  isExporting: boolean;
  uploadMoTecCsv: (file: File) => Promise<AnalysisDataPoint[] | null>;
  openInMoTec: (sessionId: string, format?: "csv" | "ld") => Promise<{ success: boolean; launched: boolean; message: string }>;
  downloadMoTecTemplate: () => void;
  fetchSessionDebrief: (sessionId: string) => Promise<SessionDebriefData | null>;
}

const TelemetryRecorderContext = createContext<
  TelemetryRecorderContextType | undefined
>(undefined);

export const TelemetryRecorderProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { save, isSaving: isExporting } = useFileSave();
  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useState({ id: null as string | null, seconds: 0, count: 0 });
  const [manualMode, setManualMode] = useState(false);
  const [recordingMode, setRecordingMode] = useState("circuit");
  const [armed, setArmed] = useState(false);
  const [armedRouteId, setArmedRouteId] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [loadedSession, setLoadedSession] = useState<
    AnalysisDataPoint[] | null
  >(null);
  const [savedSessions, setSavedSessions] = useState<SavedSessionHeader[]>([]);

  const currentSession: AnalysisDataPoint[] = [];

  // Sample the backend once per second during a capture and less often while idle.
  useEffect(() => {
    let active = true;
    let capturing = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const checkStatus = async () => {
      if (!active) return;
      try {
        const res = await backendFetch("/api/analysis/status", { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data) {
          capturing = Boolean(data.isRecording);
          setIsRecording(capturing);
          const seconds = Number.isSafeInteger(data.recordingSeconds) ? data.recordingSeconds : 0;
          const count = Number.isSafeInteger(data.recordingCount) ? data.recordingCount : 0;
          const id = capturing && typeof data.currentSessionId === "string" ? data.currentSessionId : null;
          setRecording(previous => previous.id === id && (id === null || previous.seconds >= seconds)
            ? previous
            : { id, seconds: id ? seconds : 0, count: id ? count : 0 });
          setCurrentSessionId(data.currentSessionId || null);
          setManualMode(Boolean(data.manualMode));
          setRecordingMode(data.recordingMode || "circuit");
          setArmed(Boolean(data.armed));
          setArmedRouteId(data.armedRouteId || null);
        }
      } catch (e) {
        if (active && !controller.signal.aborted) {
          console.error(
            "Failed to fetch telemetry recording status from backend:",
            e,
          );
        }
      } finally {
        if (active) timer = setTimeout(checkStatus, capturing ? 1000 : 2000);
      }
    };

    checkStatus();

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const fetchSavedSessionsList = useCallback(async () => {
    try {
      const res = await backendFetch("/api/analysis/sessions");
      const data = await res.json();
      if (Array.isArray(data)) {
        setSavedSessions(data);
      }
    } catch (e) {
      console.error("Failed to fetch saved sessions list:", e);
    }
  }, []);

  useEffect(() => {
    void fetchSavedSessionsList();
  }, [fetchSavedSessionsList]);

  const fetchCurrentSessionData = async (
    lap: number = 0,
  ): Promise<AnalysisDataPoint[]> => {
    try {
      const res = await backendFetch(
        `/api/analysis/data?lap=${lap}`,
      );
      const data = await res.json();
      if (Array.isArray(data)) {
        setLoadedSession(data);
        return data;
      }
    } catch (e) {
      console.error("Failed to fetch current session data:", e);
    }
    return [];
  };

  const clearCurrentSession = async () => {
    try {
      await backendFetch("/api/analysis/clear", {
        method: "POST",
      });
      setLoadedSession(null);
    } catch (e) {
      console.error("Failed to clear current session on backend:", e);
    }
  };

  const saveCurrentSessionToBackend = async (): Promise<string | null> => {
    try {
      const res = await backendFetch(
        "/api/analysis/sessions/save_latest",
        { method: "POST" },
      );
      const data = await res.json();
      if (res.ok && data && data.filename) {
        setIsRecording(false);
        setManualMode(false);
        await fetchSavedSessionsList();
        return data.filename;
      }
    } catch (e) {
      console.error("Failed to save session to backend:", e);
    }
    return null;
  };

  const startManualRecording = async (
    carInfo?: { ordinal?: number; name?: string; carClass?: number; pi?: number },
    mode: string = "circuit",
    routeId?: string,
  ): Promise<string | null> => {
    try {
      const res = await backendFetch("/api/analysis/recorder/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          car_ordinal: carInfo?.ordinal ?? 0,
          ordinal: carInfo?.ordinal ?? 0,
          car_name: carInfo?.name ?? "Unknown Car",
          car_class: carInfo?.carClass ?? 0,
          car_pi: carInfo?.pi ?? 0,
          mode,
          route_id: routeId,
        }),
      });
      const data = await res.json();
      if (data && data.sessionId) {
        setIsRecording(true);
        setManualMode(true);
        setRecordingMode(mode);
        setCurrentSessionId(data.sessionId);
        return data.sessionId;
      }
    } catch (e) {
      console.error("Failed to start manual recording:", e);
    }
    return null;
  };

  const stopManualRecording = async (): Promise<boolean> => {
    try {
      const res = await backendFetch("/api/analysis/recorder/stop", {
        method: "POST",
      });
      const data = await res.json();
      if (data && !data.error) {
        setIsRecording(false);
        setManualMode(false);
        await fetchSavedSessionsList();
        return true;
      }
    } catch (e) {
      console.error("Failed to stop manual recording:", e);
    }
    return false;
  };

  const armRoute = async (routeId: string, mode: string): Promise<boolean> => {
    try {
      const res = await backendFetch("/api/analysis/routes/arm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route_id: routeId, mode }),
      });
      const data = await res.json();
      if (data && data.success) {
        setArmed(true);
        setArmedRouteId(routeId);
        setRecordingMode(mode);
        return true;
      }
    } catch (e) {
      console.error("Failed to arm route:", e);
    }
    return false;
  };

  const disarmRoute = async (): Promise<boolean> => {
    try {
      const res = await backendFetch("/api/analysis/routes/disarm", {
        method: "POST",
      });
      const data = await res.json();
      if (data && data.success) {
        setArmed(false);
        setArmedRouteId(null);
        return true;
      }
    } catch (e) {
      console.error("Failed to disarm route:", e);
    }
    return false;
  };

  const loadSavedSession = async (
    filename: string,
    lap: number = 0,
  ): Promise<AnalysisDataPoint[] | null> => {
    try {
      const res = await backendFetch(
        `/api/analysis/sessions/${encodeURIComponent(filename)}?lap=${lap}`,
      );
      const data = await res.json();
      if (Array.isArray(data)) {
        setLoadedSession(data);
        return data;
      }
    } catch (e) {
      console.error(`Failed to load saved session ${filename}:`, e);
    }
    return null;
  };

  const loadSessionLaps = useCallback(async (filename: string): Promise<LapSummary[]> => {
    try {
      const res = await backendFetch(
        `/api/analysis/sessions/${encodeURIComponent(filename)}/laps`,
      );
      const data = await res.json();
      if (Array.isArray(data)) {
        return data;
      }
    } catch (e) {
      console.error(`Failed to load session laps ${filename}:`, e);
    }
    return [];
  }, []);

  const deleteSavedSession = async (filename: string): Promise<boolean> => {
    try {
      const res = await backendFetch(
        `/api/analysis/sessions/${encodeURIComponent(filename)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (data && !data.error) {
        await fetchSavedSessionsList();
        setLoadedSession(null);
        return true;
      }
    } catch (e) {
      console.error(`Failed to delete saved session ${filename}:`, e);
    }
    return false;
  };

  const exportMoTecCsv = (
    filename: string,
    raw: boolean = false,
    format: "csv" | "ld" = "ld",
  ) => {
    const params = new URLSearchParams();
    if (raw) params.set("raw", "true");
    if (format === "ld") params.set("format", "ld");
    const qs = params.toString() ? `?${params.toString()}` : "";
    const isLd = format === "ld";
    const exportFilename = isLd
      ? (raw ? `${filename}_motec_raw.zip` : `${filename}_motec.zip`)
      : (raw ? `${filename}_motec_raw.csv` : `${filename}_motec.csv`);
    const mimeType = isLd ? "application/zip" : "text/csv";
    void save({
      filename: exportFilename,
      mimeType,
      load: () =>
        fetchExportBlob(
          `/api/analysis/export/motec/${encodeURIComponent(filename)}${qs}`,
          mimeType,
        ),
    });
  };

  const uploadMoTecCsv = async (
    file: File,
  ): Promise<AnalysisDataPoint[] | null> => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await backendFetch(
        "/api/analysis/import/motec",
        {
          method: "POST",
          body: formData,
        },
      );
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const result = await res.json();
      if (result.error) throw new Error(result.error);
      return result.data as AnalysisDataPoint[];
    } catch (e) {
      console.error(`Failed to upload MoTeC CSV:`, e);
      return null;
    }
  };

  const openInMoTec = async (
    sessionId: string,
    format: "csv" | "ld" = "ld",
  ): Promise<{ success: boolean; launched: boolean; message: string }> => {
    try {
      const qs = format === "ld" ? "?format=ld" : "";
      const res = await backendFetch(
        `/api/analysis/motec/open/${encodeURIComponent(sessionId)}${qs}`,
        { method: "POST" },
      );
      const data = await res.json();
      return data;
    } catch (e: any) {
      console.error(`Failed to open session ${sessionId} in MoTeC:`, e);
      return { success: false, launched: false, message: e?.message || "Failed to open in MoTeC" };
    }
  };

  const downloadMoTecTemplate = () => {
    void save({ filename: 'FH6_HorizonTuner_MoTeC_Workspace.xml', mimeType: 'application/xml',
      load: () => fetchExportBlob('/api/analysis/motec/template', 'application/xml') });
  };

  const fetchSessionDebrief = useCallback(async (
    sessionId: string,
  ): Promise<SessionDebriefData | null> => {
    try {
      const res = await backendFetch(
        `/api/analysis/sessions/${encodeURIComponent(sessionId)}/debrief`,
      );
      const data = await res.json();
      if (data && !data.error) {
        return data as SessionDebriefData;
      }
    } catch (e) {
      console.error(`Failed to fetch debrief for session ${sessionId}:`, e);
    }
    return null;
  }, []);

  return (
    <TelemetryRecorderContext.Provider
      value={{
        isRecording,
        recordingCount: recording.id === currentSessionId ? recording.count : 0,
        recordingSeconds: recording.id === currentSessionId ? recording.seconds : 0,
        manualMode,
        recordingMode,
        armed,
        armedRouteId,
        currentSessionId,
        currentSession,
        loadedSession,
        savedSessions,
        setLoadedSession,
        clearCurrentSession,
        saveCurrentSessionToBackend,
        startManualRecording,
        stopManualRecording,
        armRoute,
        disarmRoute,
        fetchCurrentSessionData,
        fetchSavedSessionsList,
        loadSavedSession,
        loadSessionLaps,
        deleteSavedSession,
        exportMoTecCsv,
        exportMoTec: exportMoTecCsv,
        isExporting,
        uploadMoTecCsv,
        openInMoTec,
        downloadMoTecTemplate,
        fetchSessionDebrief,
      }}
    >
      {children}
    </TelemetryRecorderContext.Provider>
  );
};

export const useTelemetryRecorder = () => {
  const context = useContext(TelemetryRecorderContext);
  if (context === undefined) {
    throw new Error(
      "useTelemetryRecorder must be used within a TelemetryRecorderProvider",
    );
  }
  return context;
};
