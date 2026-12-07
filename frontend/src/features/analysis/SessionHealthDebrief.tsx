import React, { useId } from "react";
import { SessionDebriefData } from "./sessionDebriefMath";
import { useSettings } from "../../context/SettingsContext";

interface SessionHealthDebriefProps {
  debrief: DisplaySessionDebriefData;
  isLoading?: boolean;
}

type DisplaySessionDebriefData = Omit<SessionDebriefData, "tire_thermals" | "suspension" | "handling_balance"> & {
  tire_thermals: Omit<SessionDebriefData["tire_thermals"], "fl_avg" | "fr_avg" | "rl_avg" | "rr_avg"> & {
    fl_avg: number | null;
    fr_avg: number | null;
    rl_avg: number | null;
    rr_avg: number | null;
  };
  suspension: Omit<SessionDebriefData["suspension"], "peak_travel_pct" | "bottom_out_count"> & {
    peak_travel_pct: number | null;
    bottom_out_count: number | null;
  };
  handling_balance: Omit<SessionDebriefData["handling_balance"], "understeer_pct" | "oversteer_pct" | "tendency"> & {
    understeer_pct: number | null;
    oversteer_pct: number | null;
    tendency: SessionDebriefData["handling_balance"]["tendency"] | "no_data";
  };
};

const SessionHealthDebrief: React.FC<SessionHealthDebriefProps> = ({ debrief, isLoading = false }) => {
  const { t } = useSettings();
  const id = useId();

  const formatMetric = (value: number | null | undefined, suffix = "") =>
    value == null ? t("Unknown") : `${value.toFixed(1)}${suffix}`;
  const formatCount = (value: number | null | undefined) =>
    value == null ? t("Unknown") : value.toLocaleString();
  const formatDebriefStatus = (status: string) =>
    t(status === "no_data" ? "No Data" : status);

  if (isLoading) {
    return (
      <div
        className="glass-panel"
        role="status"
        aria-live="polite"
        aria-busy="true"
        style={{
          padding: "1.5rem",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem",
          color: "var(--text-secondary)",
          minHeight: "220px",
        }}
      >
        <span className="spinner-border spinner-border-sm" aria-hidden="true" />
        <span>{t("Analyzing Session Dynamics...")}</span>
      </div>
    );
  }

  const { tire_thermals, suspension, handling_balance, total_samples, valid_laps } = debrief;

  // Thermal Badge Class
  const thermalBadgeClass =
    tire_thermals.status === "Optimal"
      ? "badge text-bg-success"
      : tire_thermals.status === "Overheating"
      ? "badge text-bg-danger"
      : "badge text-bg-info";

  // Suspension Badge Class
  const suspBadgeClass =
    suspension.status === "Optimal"
      ? "badge text-bg-success"
      : suspension.status === "Severe Bottoming"
      ? "badge text-bg-danger"
      : "badge text-bg-warning";

  // Handling Badge Class
  const handlingBadgeClass =
    handling_balance.tendency === "Neutral / Balanced"
      ? "badge text-bg-success"
      : handling_balance.tendency === "Understeer Biased"
      ? "badge text-bg-info"
      : handling_balance.tendency === "no_data"
      ? "badge text-bg-secondary"
      : "badge text-bg-warning";

  const clampPct = (v: number | null | undefined) => Math.max(0, Math.min(100, Number.isFinite(v) ? (v as number) : 0));
  const [rawUnder, rawOver] = [clampPct(handling_balance.understeer_pct), clampPct(handling_balance.oversteer_pct)];
  const pctScale = rawUnder + rawOver > 100 ? 100 / (rawUnder + rawOver) : 1;
  const [understeerWidth, oversteerWidth] = [rawUnder * pctScale, rawOver * pctScale];
  const tireCorners = [
    { key: "Front Left", avg: tire_thermals.fl_avg },
    { key: "Front Right", avg: tire_thermals.fr_avg },
    { key: "Rear Left", avg: tire_thermals.rl_avg },
    { key: "Rear Right", avg: tire_thermals.rr_avg },
  ] as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", width: "100%" }}>
      {/* Cards 2x2 Grid */}
      <div className="analysis-summary-grid">
        {/* Card 1: Tire Thermal Balance */}
        <section className="glass-panel analysis-summary-card" aria-labelledby={`${id}-thermals`}>
          <div className="analysis-summary-card__header workspace-panel-header">
            <span id={`${id}-thermals`} role="heading" aria-level={3} className="workspace-panel-title" style={{ fontWeight: "bold", color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {t("Tire Thermal Balance")}
            </span>
            <span className={`${thermalBadgeClass} text-wrap text-start`} style={{ fontSize: "0.75rem", padding: "0.3rem 0.6rem" }}>
              {formatDebriefStatus(tire_thermals.status)}
            </span>
          </div>

          <dl className="m-0" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.6rem", backgroundColor: "var(--surface-1)", padding: "0.75rem", borderRadius: "var(--panel-radius)" }}>
            {tireCorners.map(({ key, avg }) => (
              <div key={key} style={{ textAlign: "center", minWidth: 0 }}>
                <dt className="fw-normal" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{t(key)}</dt>
                <dd className="m-0" style={{ fontSize: "1.1rem", fontWeight: "bold", color: "var(--text-primary)" }}>
                  {formatMetric(avg, "°C")}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Card 2: Suspension & Bottom-out */}
        <section className="glass-panel analysis-summary-card" aria-labelledby={`${id}-suspension`}>
          <div className="analysis-summary-card__header workspace-panel-header">
            <span id={`${id}-suspension`} role="heading" aria-level={3} className="workspace-panel-title" style={{ fontWeight: "bold", color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {t("Suspension Utilization")}
            </span>
            <span className={`${suspBadgeClass} text-wrap text-start`} style={{ fontSize: "0.75rem", padding: "0.3rem 0.6rem" }}>
              {formatDebriefStatus(suspension.status)}
            </span>
          </div>

          <dl className="m-0" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", alignItems: "center", gap: "0.75rem", backgroundColor: "var(--surface-1)", padding: "0.75rem", borderRadius: "var(--panel-radius)", flex: 1 }}>
            <div style={{ textAlign: "center" }}>
              <dt className="fw-normal" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{t("Peak Travel")}</dt>
              <dd className="m-0 text-primary-emphasis" style={{ fontSize: "1.25rem", fontWeight: "bold" }}>
                {formatMetric(suspension.peak_travel_pct, "%")}
              </dd>
            </div>
            <div style={{ textAlign: "center", borderLeft: "1px solid var(--divider)", paddingLeft: "0.75rem" }}>
              <dt className="fw-normal" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{t("Bottom-out Count")}</dt>
              <dd
                className={
                  suspension.bottom_out_count == null
                    ? "m-0 text-body-secondary"
                    : suspension.bottom_out_count > 0
                    ? "m-0 text-danger-emphasis"
                    : "m-0 text-success-emphasis"
                }
                style={{ fontSize: "1.25rem", fontWeight: "bold" }}
              >
                {formatCount(suspension.bottom_out_count)}
              </dd>
            </div>
          </dl>
        </section>

        {/* Card 3: Handling Dynamics & Tendency */}
        <section className="glass-panel analysis-summary-card" aria-labelledby={`${id}-handling`}>
          <div className="analysis-summary-card__header workspace-panel-header">
            <span id={`${id}-handling`} role="heading" aria-level={3} className="workspace-panel-title" style={{ fontWeight: "bold", color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {t("Cornering Balance")}
            </span>
            <span className={`${handlingBadgeClass} text-wrap text-start`} style={{ fontSize: "0.75rem", padding: "0.3rem 0.6rem" }}>
              {formatDebriefStatus(handling_balance.tendency)}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", backgroundColor: "var(--surface-1)", padding: "0.75rem", borderRadius: "var(--panel-radius)", flex: 1, justifyContent: "center" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.35rem 0.75rem", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
              <span className="d-inline-flex align-items-center gap-1"><span aria-hidden="true" style={{ width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0, backgroundColor: "var(--bs-info)" }} />{t("Understeer")}: {formatMetric(handling_balance.understeer_pct, "%")}</span>
              <span className="d-inline-flex align-items-center gap-1"><span aria-hidden="true" style={{ width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0, backgroundColor: "var(--bs-warning)" }} />{t("Oversteer")}: {formatMetric(handling_balance.oversteer_pct, "%")}</span>
            </div>
            {/* Dual Color Progress Bar */}
            <div aria-hidden="true" style={{ width: "100%", height: "8px", backgroundColor: "var(--divider)", borderRadius: "4px", overflow: "hidden", display: "flex" }}>
              <div style={{ width: `${understeerWidth}%`, backgroundColor: "var(--bs-info)" }} />
              <div style={{ width: `${oversteerWidth}%`, backgroundColor: "var(--bs-warning)" }} />
            </div>
          </div>
        </section>

        {/* Card 4: Telemetry Sample Health */}
        <section className="glass-panel analysis-summary-card" aria-labelledby={`${id}-signal`}>
          <div className="analysis-summary-card__header workspace-panel-header">
            <span id={`${id}-signal`} role="heading" aria-level={3} className="workspace-panel-title" style={{ fontWeight: "bold", color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {t("Signal Integrity")}
            </span>
            <span className="badge text-bg-success text-wrap text-start" style={{ fontSize: "0.75rem", padding: "0.3rem 0.6rem" }}>
              60 Hz {t("Active")}
            </span>
          </div>

          <dl className="m-0" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", alignItems: "center", gap: "0.75rem", backgroundColor: "var(--surface-1)", padding: "0.75rem", borderRadius: "var(--panel-radius)", flex: 1 }}>
            <div style={{ textAlign: "center" }}>
              <dt className="fw-normal" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{t("Valid Laps")}</dt>
              <dd className="m-0 text-primary-emphasis" style={{ fontSize: "1.25rem", fontWeight: "bold" }}>
                {formatCount(valid_laps)}
              </dd>
            </div>
            <div style={{ textAlign: "center", borderLeft: "1px solid var(--divider)", paddingLeft: "0.75rem" }}>
              <dt className="fw-normal" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{t("Total Samples")}</dt>
              <dd className="m-0" style={{ fontSize: "1.25rem", fontWeight: "bold", color: "var(--text-primary)" }}>
                {formatCount(total_samples)}
              </dd>
            </div>
          </dl>
        </section>

      </div>
    </div>
  );
};

export default SessionHealthDebrief;
