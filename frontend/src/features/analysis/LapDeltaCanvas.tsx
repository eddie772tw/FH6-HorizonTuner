import React, { useRef, useEffect, useMemo, useState } from "react";
import { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { useSettings } from "../../context/SettingsContext";
import { lapDistances, nearestRatioIndex } from "./analysisWindows";
import { useCanvasTheme } from '../../utils/canvasTheme';

interface LapDeltaCanvasProps {
  lapOnly?: boolean;
  fullRun?: boolean;
  primaryLapData: AnalysisDataPoint[];
  compareLapData?: AnalysisDataPoint[];
  primaryLapNumber: number;
  compareLapNumber?: number;
}

const LapDeltaCanvas: React.FC<LapDeltaCanvasProps> = ({
  lapOnly = false,
  fullRun = false,
  primaryLapData,
  compareLapData = [],
  primaryLapNumber,
  compareLapNumber = -1,
}) => {
  const { t } = useSettings();
  const theme = useCanvasTheme();
  const usablePoint = (point: AnalysisDataPoint): point is AnalysisDataPoint & {
    time: number;
    SpeedMetersPerSecond: number;
    AccelInput: number;
    BrakeInput: number;
  } =>
    typeof point.time === "number" && Number.isFinite(point.time) &&
    typeof point.SpeedMetersPerSecond === "number" && Number.isFinite(point.SpeedMetersPerSecond) &&
    typeof point.AccelInput === "number" && Number.isFinite(point.AccelInput) &&
    typeof point.BrakeInput === "number" && Number.isFinite(point.BrakeInput);
  const primaryPoints = useMemo(
    () => primaryLapData.filter(usablePoint),
    [primaryLapData],
  );
  const comparePoints = useMemo(
    () => compareLapData.filter(usablePoint),
    [compareLapData],
  );
  const axis = useMemo(() => {
    const primaryDistance = lapOnly ? lapDistances(primaryPoints) : null;
    const compareDistance = lapOnly ? lapDistances(comparePoints) : null;
    const useDistance = primaryDistance !== null && (!comparePoints.length || compareDistance !== null);
    const ratios = (points: typeof primaryPoints, distances: number[] | null) => {
      if (!points.length) return [];
      const first = points[0].time;
      const duration = points[points.length - 1].time - first;
      return distances && useDistance
        ? distances.map(distance => distance / distances[distances.length - 1])
        : points.map(point => duration > 0 ? Math.max(0, Math.min(1, (point.time - first) / duration)) : 0);
    };
    return { useDistance, primary: ratios(primaryPoints, primaryDistance), compare: ratios(comparePoints, compareDistance) };
  }, [comparePoints, lapOnly, primaryPoints]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    position: string;
    primarySpeed: number;
    compareSpeed?: number;
    throttle: number;
    brake: number;
  } | null>(null);

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Handle high DPR displays
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const width = rect.width;
      const height = rect.height;

      ctx.clearRect(0, 0, width, height);

    if (primaryPoints.length === 0) {
      ctx.fillStyle = theme.muted;
      ctx.font = `12px ${theme.font}`;
      ctx.textAlign = "center";
      ctx.fillText(t("No lap data to display."), width / 2, height / 2);
      return;
    }

    const padding = { top: 25, bottom: 25, left: 45, right: 20 };
    const chartW = width - padding.left - padding.right;
    // Reserve the gap between plots so the lower zero line does not cover the X labels.
    const chartH = (height - padding.top - padding.bottom - 25) / 2;


    // Speed Chart (Top)
    const speedTop = padding.top;

    let maxSpeed = 120;
    for (let i = 0; i < primaryPoints.length; i++) {
      const speed = primaryPoints[i].SpeedMetersPerSecond * 3.6;
      if (speed > maxSpeed) {
        maxSpeed = speed;
      }
    }
    for (let i = 0; i < comparePoints.length; i++) {
      const speed = comparePoints[i].SpeedMetersPerSecond * 3.6;
      if (speed > maxSpeed) {
        maxSpeed = speed;
      }
    }

    // Grid lines for speed
    ctx.strokeStyle = theme.chartGrid;
    ctx.lineWidth = 1;
    ctx.setLineDash(theme.chartDash);
    for (let i = 0; i <= 4; i++) {
      const y = speedTop + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();

      const speedVal = Math.round(maxSpeed - (maxSpeed / 4) * i);
      ctx.fillStyle = theme.muted;
      ctx.font = `9px ${theme.font}`;
      ctx.textAlign = "right";
      ctx.fillText(`${speedVal}`, padding.left - 6, y + 3);
    }

    // Label Top Chart
    ctx.setLineDash([]);
    ctx.fillStyle = theme.primary;
    ctx.font = `600 11px ${theme.font}`;
    ctx.textAlign = "left";
    ctx.fillText(`${t("Speed")} (km/h)`, padding.left, speedTop - 8);

    // Draw Compare Speed (Dashed Cyan)
    if (comparePoints.length > 0) {
      ctx.strokeStyle = theme.secondary;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < comparePoints.length; i++) {
        const x = padding.left + axis.compare[i] * chartW;
        const spd = comparePoints[i].SpeedMetersPerSecond * 3.6;
        const y = speedTop + chartH - (spd / maxSpeed) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (comparePoints.length === 1) {
        const spd = comparePoints[0].SpeedMetersPerSecond * 3.6;
        const y = speedTop + chartH - (spd / maxSpeed) * chartH;
        ctx.fillStyle = theme.secondary;
        ctx.beginPath();
        if (theme.linear) ctx.rect(padding.left - 3, y - 3, 6, 6);
        else ctx.arc(padding.left, y, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    // Draw Primary Speed (Solid Neon Green)
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < primaryPoints.length; i++) {
      const x = padding.left + axis.primary[i] * chartW;
      const spd = primaryPoints[i].SpeedMetersPerSecond * 3.6;
      const y = speedTop + chartH - (spd / maxSpeed) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (primaryPoints.length === 1) {
      const spd = primaryPoints[0].SpeedMetersPerSecond * 3.6;
      const y = speedTop + chartH - (spd / maxSpeed) * chartH;
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      if (theme.linear) ctx.rect(padding.left - 3, y - 3, 6, 6);
      else ctx.arc(padding.left, y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }

    // Pedal Inputs Chart (Bottom)
    const pedalTop = speedTop + chartH + 25;
    const pedalH = chartH - 10;

    // Grid lines for Pedals
    ctx.strokeStyle = theme.chartGrid;
    ctx.lineWidth = 1;
    ctx.setLineDash(theme.chartDash);
    for (let i = 0; i <= 2; i++) {
      const y = pedalTop + (pedalH / 2) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();

      const pctVal = 100 - i * 50;
      ctx.fillStyle = theme.muted;
      ctx.font = `9px ${theme.font}`;
      ctx.textAlign = "right";
      ctx.fillText(`${pctVal}%`, padding.left - 6, y + 3);
    }

    // Label Bottom Chart
    ctx.setLineDash([]);
    ctx.fillStyle = theme.text;
    ctx.font = `600 11px ${theme.font}`;
    ctx.textAlign = "left";
    ctx.fillText(`${t("Throttle & Brake Inputs")}`, padding.left, pedalTop - 8);

    // Draw Throttle (Green Fill + Line)
    ctx.strokeStyle = theme.throttle;
    ctx.fillStyle = theme.throttle;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padding.left, pedalTop + pedalH);
    for (let i = 0; i < primaryPoints.length; i++) {
      const x = padding.left + axis.primary[i] * chartW;
      const thr = primaryPoints[i].AccelInput / 255;
      const y = pedalTop + pedalH - thr * pedalH;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padding.left + (primaryPoints.length === 1 ? 0 : chartW), pedalTop + pedalH);
    ctx.closePath();
    ctx.globalAlpha = 0.15;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();

    // Draw Brake (Red Fill + Line)
    ctx.strokeStyle = theme.brake;
    ctx.fillStyle = theme.brake;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padding.left, pedalTop + pedalH);
    for (let i = 0; i < primaryPoints.length; i++) {
      const x = padding.left + axis.primary[i] * chartW;
      const brk = primaryPoints[i].BrakeInput / 255;
      const y = pedalTop + pedalH - brk * pedalH;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padding.left + (primaryPoints.length === 1 ? 0 : chartW), pedalTop + pedalH);
    ctx.closePath();
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();

    for (const [channel, color] of [["AccelInput", theme.throttle], ["BrakeInput", theme.brake]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      comparePoints.forEach((point, index) => {
        const x = padding.left + axis.compare[index] * chartW;
        const y = pedalTop + pedalH - point[channel] / 255 * pedalH;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // X axis
    ctx.fillStyle = theme.muted;
    ctx.font = `9px ${theme.font}`;
    ctx.textAlign = "center";
    const from = primaryPoints[0].time;
    const to = primaryPoints[primaryPoints.length - 1].time;
    const axisLabels = fullRun
      ? [from, (from + to) / 2, to].map(time => `${time.toFixed(2)} s`)
      : [`0% ${t(axis.useDistance ? "Lap Distance" : "Elapsed time")}`, "50%", "100%"];
    ctx.fillText(axisLabels[0], padding.left + 20, height - 6);
    ctx.fillText(axisLabels[1], padding.left + chartW / 2, height - 6);
    ctx.fillText(axisLabels[2], padding.left + chartW - 20, height - 6);
    };

    draw();

    const container = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        draw();
      });
      observer.observe(container);
    }

    return () => {
      if (observer) {
        observer.disconnect();
      }
    };
  }, [axis, fullRun, primaryPoints, comparePoints, t, theme]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || primaryPoints.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const paddingLeft = 45;
    const paddingRight = 20;
    const chartW = rect.width - paddingLeft - paddingRight;

    if (chartW <= 0) return;
    const relX = Math.max(0, Math.min(chartW, x - paddingLeft));
    const ratio = relX / chartW;
    const primaryIdx = nearestRatioIndex(axis.primary, ratio);
    const pPoint = primaryPoints[primaryIdx];

    let cSpeed: number | undefined = undefined;
    if (comparePoints.length > 0) {
      const compIdx = nearestRatioIndex(axis.compare, ratio);
      cSpeed = comparePoints[compIdx].SpeedMetersPerSecond * 3.6;
    }

    setHoverInfo({
      position: fullRun ? `${pPoint.time.toFixed(2)} s` : `${Math.round(ratio * 100)}%`,
      primarySpeed: Math.round(pPoint.SpeedMetersPerSecond * 3.6),
      compareSpeed: cSpeed !== undefined ? Math.round(cSpeed) : undefined,
      throttle: Math.round((pPoint.AccelInput / 255) * 100),
      brake: Math.round((pPoint.BrakeInput / 255) * 100),
    });
  };

  const handleMouseLeave = () => {
    setHoverInfo(null);
  };

  return (
    <div
      ref={containerRef}
      className="glass-panel core-theme-chart"
      style={{
        padding: "1rem",
        display: "flex",
        flexDirection: "column",
        height: "360px",
        position: "relative",
      }}
    >
      {/* Header with Legend & Hover Info */}
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
        <div className="d-flex align-items-center flex-wrap gap-2">
          <span style={{ fontWeight: "bold", color: "var(--text-primary)", fontSize: "0.95rem" }}>
            {t(fullRun ? "Speed & Driver Inputs" : "Speed & Input Delta")}
          </span>
          <span style={{ fontSize: "0.75rem", color: "var(--primary)", display: "flex", alignItems: "center", gap: "4px" }}>
            <span style={{ width: "10px", height: "3px", background: "var(--primary)", display: "inline-block" }} />
            {fullRun ? t("Selected recording") : !lapOnly && primaryLapNumber === 0 ? t("Current Session") : t("Lap {lap}", { lap: primaryLapNumber })}
          </span>
          {comparePoints.length > 0 && compareLapNumber >= 0 && (
            <span style={{ fontSize: "0.75rem", color: "var(--secondary)", display: "flex", alignItems: "center", gap: "4px" }}>
              <span style={{ width: "10px", height: "3px", background: "var(--secondary)", borderTop: "1px dashed var(--secondary)", display: "inline-block" }} />
              {t("vs Lap {lap}", { lap: compareLapNumber })}
            </span>
          )}
        </div>

        {/* Hover Snapshot Badge */}
        {hoverInfo && (
          <div style={{ fontSize: "0.8rem", color: "var(--text-primary)", background: "var(--surface-1)", padding: "0.2rem 0.6rem", borderRadius: "4px", border: "1px solid var(--glass-border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{hoverInfo.position} | </span>
            <span style={{ color: "var(--primary)" }}>{hoverInfo.primarySpeed} km/h </span>
            {hoverInfo.compareSpeed !== undefined && (
              <span style={{ color: "var(--secondary)" }}>
                (vs {hoverInfo.compareSpeed} km/h, Δ {(hoverInfo.primarySpeed - hoverInfo.compareSpeed > 0 ? "+" : "") + (hoverInfo.primarySpeed - hoverInfo.compareSpeed)} km/h)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Canvas */}
      <div style={{ flex: 1, minHeight: 0, position: "relative", width: "100%", height: "100%" }}>
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair" }}
        />
      </div>
    </div>
  );
};

export default LapDeltaCanvas;
