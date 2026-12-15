import type { TimeWindow } from "./analysisWindows";

interface FullRunTimelineProps {
  readonly t: (key: string) => string;
  readonly timeline: TimeWindow;
  readonly selected: TimeWindow | null;
  readonly onChange: (value: TimeWindow | null) => void;
}

export function FullRunTimeline({ t, timeline: [first, last], selected, onChange }: FullRunTimelineProps) {
  const [start, end] = selected ?? [first, last];
  const formatTime = (seconds: number) => `${seconds.toFixed(3)} s`;
  return (
    <fieldset className="glass-panel p-3">
      <legend className="float-none w-auto fs-6 mb-2">{t("Recording timeline")}</legend>
      <div className="d-flex flex-column gap-2">
        <label>
          <span>{t("Range start")} <strong>{formatTime(start)}</strong></span>
          <input className="form-range" type="range" min={first} max={last} step="any" value={start}
            aria-label={t("Range start")} aria-valuetext={formatTime(start)}
            onChange={event => onChange([Math.min(Number(event.target.value), end), end])} />
        </label>
        <label>
          <span>{t("Range end")} <strong>{formatTime(end)}</strong></span>
          <input className="form-range" type="range" min={first} max={last} step="any" value={end}
            aria-label={t("Range end")} aria-valuetext={formatTime(end)}
            onChange={event => onChange([start, Math.max(Number(event.target.value), start)])} />
        </label>
        <button type="button" className="btn btn-sm btn-outline-secondary align-self-start"
          disabled={!selected || (start === first && end === last)} onClick={() => onChange(null)}>
          {t("Reset time range")}
        </button>
      </div>
    </fieldset>
  );
}
