import { setTelemetryText } from '../../../utils/telemetryDisplay';
import { tireRadarRadius } from '../../../utils/tireRadarScale';
import React, { useEffect, useRef } from 'react';
import { telemetryEmitter } from '../../../hooks/useTelemetry';
import { readCanvasTheme, observeCanvasTheme, type CanvasTheme } from '../../../utils/canvasTheme';
import { useTelemetryCardPaint } from './TelemetryCardVisibility';
import { useSettings } from '../../../context/SettingsContext';
import {
  addTireTemperature, clearTireTemperatureHistogram, createTireTemperatureHistogram,
  peakTireTemperatureCount, removeTireTemperature, resizeTireTemperatureHistogram,
  tireTemperatureBinCount, TIRE_TEMPERATURE_MIN, TIRE_TEMPERATURE_MAX,
  type TireTemperatureHistogram,
} from '../../../utils/tireTemperatureHistogram';

const getTempColor = (temp: number, theme: CanvasTheme) => {
  if (temp < 167) return theme.cold;
  if (temp > 221) return theme.hot;
  return theme.normal;
};

// --- COMPONENT: TireRadar ---
interface TireRadarProps {
  title: string;
  isLeft: boolean;
  tireIdx: number;
  renderCharts?: boolean;
}

const TireRadar: React.FC<TireRadarProps> = React.memo(({ title, isLeft, tireIdx, renderCharts = true }) => {
  const paint = useTelemetryCardPaint();
  const syncBuffersRef = useRef(() => {});
  const radarSizeRef = useRef(30);
  const containerRef = useRef<HTMLDivElement>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement>(null);
  const tempCanvasRef = useRef<HTMLCanvasElement>(null);
  const hist = useRef<{ temp: number, x: number, y: number, time: number }[]>([]);
  const histogramRef = useRef<TireTemperatureHistogram | null>(null);
  if (histogramRef.current === null) {
    histogramRef.current = createTireTemperatureHistogram(tireTemperatureBinCount(90));
  }
  const histogram = histogramRef.current;
  const latestSample = useRef({ temp: 0, ratio: 0, angle: 0, x: NaN, y: NaN, magnitude: NaN, estimated: false, time: 0 });
  const offsetRef = useRef(0);
  const tempLabelRef = useRef<HTMLSpanElement>(null);

  const combinedRef = useRef<HTMLSpanElement>(null);
  const angRef = useRef<HTMLSpanElement>(null);
  const ratioRef = useRef<HTMLSpanElement>(null);
  const prevCar = useRef<number | null>(null);
  const prevRace = useRef<number | null>(null);
  const redrawRef = useRef(() => {});
  const bgCacheRef = useRef<{ canvas: OffscreenCanvas | null }>({ canvas: null });
  
  // 保存 DOM 的實體邏輯尺寸 (CSS 像素)
  const tempSizeRef = useRef({ w: 90, h: 28 });
  const { convertTemp, t } = useSettings();
  const radarLabel = t('Combined slip. Dashed ring 1.0, outer ring 2.0+. Approximate values are marked ≈.');

  useEffect(() => {
    if (!renderCharts) {
      const rCanvas = radarCanvasRef.current;
      if (rCanvas && paint.canPaint()) {
        const ctx = rCanvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, rCanvas.width, rCanvas.height);
      }
      hist.current.length = 0;
      offsetRef.current = 0;
      clearTireTemperatureHistogram(histogram);
    }
  }, [renderCharts, histogram, paint]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Resize events measure once, including while hidden. Reentry/DPR changes
    // update backing buffers from these retained CSS sizes without layout reads.
    const syncCanvasBuffers = () => {
      if (!paint.canPaint()) return;
      const dpr = window.devicePixelRatio || 1;
      const rCanvas = radarCanvasRef.current;
      if (rCanvas) {
        const size = radarSizeRef.current;
        const pixels = Math.floor(size * dpr);
        if (rCanvas.width !== pixels || rCanvas.height !== pixels) {
          rCanvas.width = pixels;
          rCanvas.height = pixels;
          rCanvas.style.width = `${size}px`;
          rCanvas.style.height = `${size}px`;
          bgCacheRef.current.canvas = null;
        }
      }
      const tCanvas = tempCanvasRef.current;
      if (tCanvas) {
        const { w, h } = tempSizeRef.current;
        const pixelW = Math.floor(w * dpr), pixelH = Math.floor(h * dpr);
        if (tCanvas.width !== pixelW || tCanvas.height !== pixelH) {
          tCanvas.width = pixelW;
          tCanvas.height = pixelH;
          tCanvas.style.width = `${w}px`;
          tCanvas.style.height = `${h}px`;
        }
      }
    };
    const measure = () => {
      const radarParent = radarCanvasRef.current?.parentElement;
      if (radarParent) radarSizeRef.current = Math.max(30, Math.min(radarParent.clientWidth, radarParent.clientHeight));
      const tempParent = tempCanvasRef.current?.parentElement;
      if (tempParent) {
        const w = Math.max(35, tempParent.clientWidth), h = Math.max(16, tempParent.clientHeight);
        tempSizeRef.current = { w, h };
        resizeTireTemperatureHistogram(histogram, tireTemperatureBinCount(w), hist.current);
      }
      syncCanvasBuffers();
      redrawRef.current();
    };
    syncBuffersRef.current = syncCanvasBuffers;
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(container);
    measure();
    return () => {
      resizeObserver.disconnect();
      syncBuffersRef.current = () => {};
    };
  }, [histogram, paint]);

  useEffect(() => {
    let theme = readCanvasTheme();
    bgCacheRef.current.canvas = null;
    const stopThemeObserver = observeCanvasTheme(() => {
      theme = readCanvasTheme();
      bgCacheRef.current.canvas = null;
      draw();
    });

    const getOrCreateBgCache = (scaledRadius: number, plotRadius: number): OffscreenCanvas | null => {
      const dpr = window.devicePixelRatio || 1;
      const cache = bgCacheRef.current;
      const targetSize = Math.floor(scaledRadius * 2);
      if (cache.canvas && cache.canvas.width === targetSize) {
        return cache.canvas;
      }
      try {
        const offscreen = new OffscreenCanvas(targetSize, targetSize);
        const ctx = offscreen.getContext('2d') as OffscreenCanvasRenderingContext2D | null;
        if (!ctx) return null;

        ctx.clearRect(0, 0, offscreen.width, offscreen.height);
        ctx.beginPath();
        ctx.arc(scaledRadius, scaledRadius, plotRadius, 0, Math.PI * 2);
        ctx.strokeStyle = theme.muted;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 2 * dpr;
        ctx.stroke();

        ctx.beginPath();
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1 * dpr;
        ctx.moveTo(scaledRadius - plotRadius, scaledRadius); ctx.lineTo(scaledRadius + plotRadius, scaledRadius);
        ctx.moveTo(scaledRadius, scaledRadius - plotRadius); ctx.lineTo(scaledRadius, scaledRadius + plotRadius);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(scaledRadius, scaledRadius, plotRadius * tireRadarRadius(0.5), 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.globalAlpha = 1;
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.arc(scaledRadius, scaledRadius, plotRadius * tireRadarRadius(1), 0, Math.PI * 2);
        ctx.strokeStyle = theme.muted;
        ctx.stroke();
        ctx.setLineDash([]);
        if (plotRadius >= 30 * dpr) {
          ctx.font = `${9 * dpr}px ${theme.font}`;
          ctx.fillStyle = theme.muted;
          ctx.fillText('1.0', scaledRadius + 2 * dpr, scaledRadius - plotRadius * tireRadarRadius(1) + 9 * dpr);
        }

        cache.canvas = offscreen;
        return offscreen;
      } catch {
        return null;
      }
    };

    const handleUpdate = (e: any) => {
      const liveData = e.detail;
      if ((window as any).__IS_HUD_PAUSED__ || !liveData) return;

      if ((prevCar.current !== null && prevCar.current !== liveData.CarOrdinal) ||
        (prevRace.current !== null && prevRace.current !== liveData.IsRaceOn)) {
        hist.current.length = 0;
        offsetRef.current = 0;
        clearTireTemperatureHistogram(histogram);
      }
      prevCar.current = liveData.CarOrdinal;
      prevRace.current = liveData.IsRaceOn;

      if (liveData.IsRaceOn !== 1) return;

      const now = performance.now();
      const sample = latestSample.current;
      sample.time = now;
      sample.temp = liveData.TireTemp?.[tireIdx] ?? 0;
      sample.ratio = liveData.TireSlipRatio?.[tireIdx] ?? NaN;
      sample.angle = liveData.TireSlipAngle?.[tireIdx] ?? NaN;
      const directionLength = Math.hypot(sample.angle, sample.ratio);
      const combined = liveData.TireCombinedSlip?.[tireIdx];
      sample.estimated = !Number.isFinite(combined);
      sample.magnitude = sample.estimated ? directionLength : Math.abs(combined);
      // A nonzero combined reading alone gives no bearing. Keep its readout and break the trail.
      const scale = directionLength > 0 ? tireRadarRadius(sample.magnitude) / directionLength : NaN;
      sample.x = sample.magnitude === 0 ? 0 : sample.angle * scale;
      sample.y = sample.magnitude === 0 ? 0 : sample.ratio * scale;
      const { temp: cTemp, x, y } = sample;

      if (renderCharts) {
        // [PERF] Use O(1) circular buffer instead of O(N) Array.shift() in the render loop.
        if (hist.current.length < 900) {
          hist.current.push({ temp: cTemp, x, y, time: now });
        } else {
          const idx = offsetRef.current;
          const old = hist.current[idx];
          if (old) {
            removeTireTemperature(histogram, old.temp);
            old.temp = cTemp; old.x = x; old.y = y; old.time = now;
          }
          offsetRef.current = (idx + 1) % 900;
        }
        addTireTemperature(histogram, cTemp);
      }


      draw();
    };

    const draw = () => {
      if (!paint.canPaint()) return;
      syncBuffersRef.current();
      const { temp: cTemp, ratio: cRatio, angle: cAngle, time: now } = latestSample.current;
      const { magnitude, estimated, x, y } = latestSample.current;
      setTelemetryText(combinedRef.current, Number.isFinite(magnitude) ? (estimated ? '≈' : '') + magnitude.toFixed(2) : '—');
      if (angRef.current) {
        setTelemetryText(angRef.current, Number.isFinite(cAngle) ? cAngle.toFixed(2) : '—');
        angRef.current.style.color = Math.abs(cAngle) > 1.0 ? 'var(--instrument-danger, var(--bs-danger))' : 'var(--text-secondary)';
      }
      if (ratioRef.current) {
        setTelemetryText(ratioRef.current, Number.isFinite(cRatio) ? cRatio.toFixed(2) : '—');
        ratioRef.current.style.color = Math.abs(cRatio) > 1.0 ? 'var(--instrument-danger, var(--bs-danger))' : 'var(--text-secondary)';
      }


      // 1. Radar Canvas 繪製 (純動態對齊 Buffer 尺寸)
      const rCanvas = radarCanvasRef.current;
      if (rCanvas && rCanvas.width > 0) {
        const ctx = rCanvas.getContext('2d');
        if (ctx) {
          ctx.save();
          try {
          ctx.clearRect(0, 0, rCanvas.width, rCanvas.height);
          const dpr = window.devicePixelRatio || 1;
          const center = rCanvas.width / 2;
          const plotRadius = Math.max(0, center - 6.6 * dpr);
          const isLosingGrip = magnitude > 1;

          // 保留靜態抓地力雷達圖背景
          const bg = getOrCreateBgCache(center, plotRadius);
          if (bg) {
            ctx.drawImage(bg, 0, 0);
          }

          if (renderCharts) {
            const histLen = hist.current.length;
            let startIdx = histLen - 1;
            while (startIdx >= 0) {
              const checkIdx = histLen < 900 ? startIdx : (offsetRef.current + startIdx) % histLen;
              if (now - hist.current[checkIdx].time > 3000) break;
              startIdx--;
            }
            const firstValidIdx = startIdx + 1;

            if (firstValidIdx < histLen) {
              ctx.beginPath();
              ctx.strokeStyle = theme.historyLine;
              ctx.lineWidth = 2 * dpr;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              let startSegment = true;
              for (let i = firstValidIdx; i < histLen; i++) {
                const idx = histLen < 900 ? i : (offsetRef.current + i) % histLen;
                const p = hist.current[idx];
                if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { startSegment = true; continue; }
                const cx = center + p.x * plotRadius;
                const cy = center + p.y * plotRadius;
                if (startSegment) ctx.moveTo(cx, cy);
                else ctx.lineTo(cx, cy);
                startSegment = false;
              }
              ctx.stroke();
            }

            if (Number.isFinite(x) && Number.isFinite(y)) {
              const dotColor = isLosingGrip ? theme.danger : theme.primary;
              const dotCenterX = center + x * plotRadius;
              const dotCenterY = center + y * plotRadius;
              const hasGlow = !theme.flat && theme.glowStrength > 0;
              ctx.strokeStyle = dotColor;
              ctx.fillStyle = dotColor;
              ctx.shadowColor = hasGlow ? dotColor : 'transparent';
              ctx.shadowBlur = hasGlow ? theme.glowStrength * 6 * dpr : 0;
              ctx.lineWidth = 1.6 * dpr;
              if (isLosingGrip) {
                const size = 4.5 * dpr;
                ctx.beginPath();
                ctx.moveTo(dotCenterX, dotCenterY - size);
                ctx.lineTo(dotCenterX + size, dotCenterY);
                ctx.lineTo(dotCenterX, dotCenterY + size);
                ctx.lineTo(dotCenterX - size, dotCenterY);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = theme.text;
                ctx.lineWidth = dpr;
                ctx.stroke();
              } else if (theme.linear) {
                ctx.strokeRect(dotCenterX - 5 * dpr, dotCenterY - 5 * dpr, 10 * dpr, 10 * dpr);
                ctx.fillRect(dotCenterX - 2.5 * dpr, dotCenterY - 2.5 * dpr, 5 * dpr, 5 * dpr);
              } else {
                ctx.beginPath();
                ctx.arc(dotCenterX, dotCenterY, 5.8 * dpr, 0, Math.PI * 2);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(dotCenterX, dotCenterY, 3.2 * dpr, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
          } finally {
            ctx.restore();
          }
        }
      }

      // 2. Temp Canvas 高畫質 100% 自適應繪製
      const tCanvas = tempCanvasRef.current;
      if (tCanvas) {
        const ctx = tCanvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const tw = tempSizeRef.current.w;
          const th = tempSizeRef.current.h;

          ctx.save();
          try {
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, tw, th);

          const tempMinScale = TIRE_TEMPERATURE_MIN;
          const tempMaxScale = TIRE_TEMPERATURE_MAX;
          const tempRange = tempMaxScale - tempMinScale;

          // 保留最底部的靜態三色區域基準線
          const coldX = Math.max(0, Math.min(tw, ((167 - tempMinScale) / tempRange) * tw));
          const hotX = Math.max(0, Math.min(tw, ((221 - tempMinScale) / tempRange) * tw));
          const lineY = th - 1;

          ctx.lineWidth = 1.5;
          ctx.strokeStyle = theme.cold;
          ctx.beginPath(); ctx.moveTo(0, lineY); ctx.lineTo(coldX, lineY); ctx.stroke();
          ctx.strokeStyle = theme.normal;
          ctx.beginPath(); ctx.moveTo(coldX, lineY); ctx.lineTo(hotX, lineY); ctx.stroke();
          ctx.strokeStyle = theme.hot;
          ctx.beginPath(); ctx.moveTo(hotX, lineY); ctx.lineTo(tw, lineY); ctx.stroke();

          // 僅在 renderCharts === true 時繪製彩色分佈直方圖柱
          if (renderCharts) {
            const bins = histogram.bins;
            const numBins = bins.length;
            const tempPerBin = tempRange / numBins;
            const maxBinCount = peakTireTemperatureCount(histogram);

            const barW = tw / numBins;
            const drawW = barW > 1.2 ? barW - 0.3 : barW;
            const hScale = (th - 6) / maxBinCount;
            for (let i = 0; i < numBins; i++) {
              let h = bins[i] * hScale;
              if (h < 2) h = 2;

              const binTempMid = tempMinScale + (i + 0.5) * tempPerBin;
              ctx.fillStyle = getTempColor(binTempMid, theme);
              ctx.fillRect(i * barW, th - 2 - h, drawW, h);
            }
          }

          if (cTemp > 0) {
            const currentT = Math.max(tempMinScale, Math.min(tempMaxScale, cTemp));
            const lineX = ((currentT - tempMinScale) / tempRange) * tw;
            const hasGlow = !theme.flat && theme.glowStrength > 0;
            ctx.beginPath();
            ctx.strokeStyle = theme.pointer;
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            if (hasGlow) {
              ctx.shadowColor = theme.pointer;
              ctx.shadowBlur = theme.glowStrength * 3;
            }
            ctx.moveTo(lineX, 0);
            ctx.lineTo(lineX, th);
            ctx.stroke();

            if (tempLabelRef.current) {
              const pct = (lineX / tw) * 100;
              setTelemetryText(tempLabelRef.current, `${Math.round(convertTemp(cTemp).value)}`);
              tempLabelRef.current.style.left = `${pct}%`;
              tempLabelRef.current.style.transform = pct > 50
                ? 'translateX(calc(-100% - 2px))'
                : 'translateX(2px)';
            }
          }
          } finally {
            ctx.restore();
          }
        }
      }
    };

    const stopRepaint = paint.subscribe(draw);
    redrawRef.current = draw;
    draw();
    telemetryEmitter.addEventListener('update', handleUpdate);
    return () => {
      stopRepaint();
      stopThemeObserver();
      redrawRef.current = () => {};
      telemetryEmitter.removeEventListener('update', handleUpdate);
    };
  }, [tireIdx, convertTemp, renderCharts, histogram, paint]);

  return (
    <div
      ref={containerRef}
      className={`telemetry-instrument-panel d-flex gap-2 align-items-center p-2 rounded-3 border h-100 overflow-hidden ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}
      style={{ background: 'var(--surface-1)', borderColor: 'var(--glass-border) !important', minHeight: 0 }}
    >
      {/* 雷達圖區 (固定佔據 ~38% 寬度) */}
      <div className="d-flex flex-column align-items-center justify-content-center h-100 overflow-hidden" style={{ flex: '0 0 38%', maxWidth: '42%', minWidth: '40px' }}>
        <div className="instrument-readout-label fw-bold text-body mb-1 fs-8 flex-shrink-0 text-truncate">{title}</div>
        <div className="w-100 flex-grow-1 position-relative d-flex align-items-center justify-content-center overflow-hidden" style={{ minHeight: 0 }}>
          <canvas ref={radarCanvasRef} className="position-absolute" role="img" aria-label={`${title} — ${radarLabel}`} title={radarLabel} />
        </div>
      </div>

      {/* 右側資訊與胎溫分佈區 (占據剩餘 ~62% 寬度, 垂直自適應充滿 100% 高度) */}
      <div className="d-flex flex-column h-100 overflow-hidden" style={{ flex: '1 1 0%', minWidth: 0, gap: '2px', containerType: 'inline-size' }}>
        {/* ANG & RAT 數據大字體標頭 */}
        <div className="d-grid align-items-center flex-shrink-0" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '4px' }}>
          <div className="d-flex flex-column align-items-start">
            <span title={t("Slip Angle")} style={{ fontSize: '0.6rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--bs-secondary-color, rgba(108,117,125,0.85))', fontWeight: 600 }}>{t("ANG")}</span>
            <span className="fw-bold font-monospace" ref={angRef} style={{ color: 'var(--text-primary)', fontSize: 'clamp(0.65rem, 14cqi, 1.45rem)', lineHeight: 1.0 }}>0.00</span>
          </div>
          <div className="d-flex flex-column align-items-start">
            <span title={t("Slip Ratio")} style={{ fontSize: '0.6rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--bs-secondary-color, rgba(108,117,125,0.85))', fontWeight: 600 }}>{t("RAT")}</span>
            <span className="fw-bold font-monospace" ref={ratioRef} style={{ color: 'var(--text-primary)', fontSize: 'clamp(0.65rem, 14cqi, 1.45rem)', lineHeight: 1.0 }}>0.00</span>
          </div>
        </div>

        <div className="d-flex align-items-baseline gap-1 fs-8 lh-1 text-body-secondary" title={radarLabel}>
          <span>{t('Combined Slip')}</span>
          <span ref={combinedRef} className="fw-bold font-monospace text-body">—</span>
        </div>

        {/* 胎溫分佈直方圖區 (垂直高度自適應充滿剩餘空間，消除中央空白) */}
        <div className="flex-grow-1 position-relative w-100 overflow-hidden" style={{ minHeight: '24px' }}>
          <canvas ref={tempCanvasRef} className="position-absolute top-0 start-0 w-100 h-100" style={{ display: 'block' }} />
          <span
            ref={tempLabelRef}
            className="telemetry-temperature-label"
            style={{
              position: 'absolute',
              top: '1px',
              left: '50%',
              transform: 'translateX(2px)',
              fontSize: '0.95rem',
              fontFamily: "'Courier New', monospace",
              fontWeight: 700,
              color: '#fff',
              background: 'rgba(0,0,0,0.65)',
              borderRadius: '2px',
              padding: '0 3px',
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              userSelect: 'none',
              zIndex: 2,
            }}
          >0</span>
        </div>
      </div>
    </div>
  );
});

export default TireRadar;
