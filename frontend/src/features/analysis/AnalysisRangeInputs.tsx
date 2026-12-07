import type { AnalysisDataPoint } from "../../context/TelemetryRecorderContext";
import { finite, type SampleWindow } from "./analysisWindows";

interface AnalysisRangeInputsProps {
  readonly title: string;
  readonly startLabel: string;
  readonly endLabel: string;
  readonly resetLabel: string;
  readonly points: AnalysisDataPoint[];
  readonly bounds: SampleWindow;
  readonly onChange: (bounds: SampleWindow | null) => void;
}

export function AnalysisRangeInputs({
  title, startLabel, endLabel, resetLabel, points, bounds: [start, end], onChange,
}: AnalysisRangeInputsProps) {
  const last = points.length - 1;
  if (last < 1) return null;
  const timestamp = (index: number) => {
    const time = points[index].time;
    return finite(time) ? `${time.toFixed(2)} s` : String(index + 1);
  };
  return (
    <fieldset className="glass-panel p-3 mb-3">
      <legend className="float-none w-auto fs-6 mb-2">{title}</legend>
      <div className="d-flex flex-column gap-2">
        <label>
          <span>{startLabel} <strong>{timestamp(start)}</strong></span>
          <input className="form-range" type="range" min={0} max={last}
            value={start} aria-label={startLabel} aria-valuetext={timestamp(start)}
            onChange={event => onChange([Math.min(Number(event.target.value), end - 1), end])} />
        </label>
        <label>
          <span>{endLabel} <strong>{timestamp(end)}</strong></span>
          <input className="form-range" type="range" min={0} max={last}
            value={end} aria-label={endLabel} aria-valuetext={timestamp(end)}
            onChange={event => onChange([start, Math.max(Number(event.target.value), start + 1)])} />
        </label>
        <button type="button" className="btn btn-sm btn-outline-secondary align-self-start"
          disabled={start === 0 && end === last} onClick={() => onChange(null)}>
          {resetLabel}
        </button>
      </div>
    </fieldset>
  );
}
