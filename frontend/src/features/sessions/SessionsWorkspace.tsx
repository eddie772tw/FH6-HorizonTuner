import { useId, useRef, type KeyboardEvent } from "react";
import type { WorkspaceProps } from "../../app/AppShell";
import { useSettings } from "../../context/SettingsContext";
import { RaceRecorderView } from "../analysis/RaceRecorderView";
import AnalysisView from "../analysis/AnalysisView";
import { useSessionsState } from "./SessionsStateProvider";
import type { AnalysisPanel } from "./sessionSelection";
import type { ValidationReviewSlotHostProps } from "./validationReviewSlot";

const panels = [
  ["recorder", "Race Recorder"],
  ["lap", "Lap Analysis"],
  ["full", "Post-Race Analysis"],
] as const;

export function SessionsWorkspace({
  reviewSlot,
  renderReviewSlot,
  onOpenSessions,
}: WorkspaceProps & ValidationReviewSlotHostProps) {
  const { t } = useSettings();
  const { state: { panel }, setPanel } = useSessionsState();
  const id = useId();
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1
      : event.key === "ArrowRight" ? (index + 1) % panels.length
      : event.key === "ArrowLeft" ? (index + panels.length - 1) % panels.length : null;
    if (next === null) return;
    event.preventDefault();
    setPanel(panels[next][0]);
    tabs.current[next]?.focus();
  };

  const renderPanel = (value: AnalysisPanel) => (
    <>
      {value === "recorder" ? <RaceRecorderView /> : (
        <AnalysisView key={value} onLatestAnalysis={() => onOpenSessions({ kind: "latest-analysis" })} />
      )}
      {value === "full" && reviewSlot && renderReviewSlot ? renderReviewSlot(reviewSlot) : null}
    </>
  );

  return (
    <div className="sessions-workspace">
      <div className="workspace-toolbar">
        <div className="workspace-tabs nav" role="tablist" aria-label={t("Telemetry Analysis")}>
          {panels.map(([value, label], index) => (
            <button key={value} type="button" role="tab" id={`${id}-tab-${value}`}
              aria-controls={`${id}-panel-${value}`} aria-selected={panel === value}
              tabIndex={panel === value ? 0 : -1} ref={element => { tabs.current[index] = element; }}
              onKeyDown={event => onTabKey(event, index)} onClick={() => setPanel(value)}
              className={`nav-link btn-sm ${panel === value ? "active fw-bold" : ""}`}>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {panels.map(([value]) => (
        <div key={value} id={`${id}-panel-${value}`} role="tabpanel" aria-labelledby={`${id}-tab-${value}`}
          hidden={panel !== value} tabIndex={0}>
          {panel === value && renderPanel(value)}
        </div>
      ))}
    </div>
  );
}
