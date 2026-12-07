//! Independent measured fixed-ratio EV model. No ICE peak-RPM gearing heuristics.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvGearboxSetup {
    pub final_drive: Option<f64>,
    pub gear_ratios: Vec<Option<f64>>,
    pub final_drive_adjustable: bool,
    pub gear_adjustable: Vec<bool>,
    pub all_forward_gears_confirmed: bool,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct EvMoments {
    pub count: usize,
    pub mean: f64,
    pub m2: f64,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvCurveBin {
    pub rpm: f64,
    pub power_watts: f64,
    pub torque_newtons: f64,
    pub count: usize,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvGearMeasurement {
    pub gear: usize,
    pub accepted_ms: f64,
    pub positive_samples: usize,
    pub zero_output_samples: usize,
    pub lowest_rpm: f64,
    pub highest_rpm: f64,
    pub reported_max_rpm: f64,
    pub cutoff: EvMoments,
    pub rpm_per_kmh: EvMoments,
    pub front_ratio: EvMoments,
    pub rear_ratio: EvMoments,
    pub curve: Vec<EvCurveBin>,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvGearingInput {
    pub setup: EvGearboxSetup,
    pub candidate_final_drive: Option<f64>,
    pub measurements: Vec<EvGearMeasurement>,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvGearEnvelope {
    pub gear: usize,
    pub lowest_rpm: f64,
    pub highest_rpm: f64,
    pub power_band_start_rpm: f64,
    pub power_band_end_rpm: f64,
    pub peak_power_kw: f64,
    pub bound_rpm: f64,
    pub bound_kind: String,
    pub baseline_rpm_per_kmh: f64,
    pub bound_speed_kmh: f64,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvGearingResult {
    pub model: String,
    pub basis: String,
    pub final_drive: Option<f64>,
    pub gears: Vec<Option<f64>>,
    pub adjustability: EvAdjustability,
    pub envelopes: Vec<EvGearEnvelope>,
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvAdjustability {
    pub final_drive: bool,
    pub gears: Vec<bool>,
}
fn positive(n: f64) -> bool {
    n.is_finite() && n > 0.0
}
/// Confirmed forward gear ratios must decrease strictly even across unconfirmed (`None`) gaps.
pub(crate) fn confirmed_ratios_decreasing(ratios: impl IntoIterator<Item = f64>) -> bool {
    let mut prev: Option<f64> = None;
    for ratio in ratios {
        if !positive(ratio) || prev.is_some_and(|p| !(ratio < p)) {
            return false;
        }
        prev = Some(ratio);
    }
    true
}
fn stable(s: &EvMoments) -> bool {
    if s.count < 30 || !positive(s.mean) || !s.m2.is_finite() || s.m2 < 0.0 {
        return false;
    }
    let variance = s.m2 / s.count as f64;
    let cv = if variance.is_normal() || s.m2 == 0.0 {
        variance.sqrt() / s.mean
    } else {
        (s.m2.sqrt() / s.mean) / (s.count as f64).sqrt()
    };
    cv.is_finite() && cv <= 0.02
}
fn valid_cutoff(g: &EvGearMeasurement) -> bool {
    let (c, max) = (&g.cutoff, g.reported_max_rpm);
    c.mean.is_finite()
        && c.m2.is_finite()
        && c.m2 >= 0.0
        && (c.count == 0 || positive(c.mean) && c.mean >= max * 0.85 && c.mean <= max * 1.03)
}
pub fn ready(g: &EvGearMeasurement) -> bool {
    qualification_reasons(g).is_empty()
}
pub fn qualification_reasons(g: &EvGearMeasurement) -> Vec<&'static str> {
    let mut reasons = vec![];
    if !g.accepted_ms.is_finite() || g.accepted_ms < 3000.0 {
        reasons.push("EV needs more continuous output data");
    }
    if g.positive_samples < 90 {
        reasons.push("EV needs more positive output samples");
    }
    if !(positive(g.reported_max_rpm)
        && g.reported_max_rpm <= 100_000.0
        && positive(g.lowest_rpm)
        && positive(g.highest_rpm)
        && g.lowest_rpm <= g.reported_max_rpm * 0.4
        && g.highest_rpm >= g.reported_max_rpm * 0.85
        && g.highest_rpm <= g.reported_max_rpm * 1.03
        && valid_cutoff(g))
    {
        reasons.push("EV needs low and high RPM coverage");
    }
    if !(g.curve.iter().filter(|b| b.count >= 3).count() >= 8
        && g.curve.len() <= 207
        && g.curve.iter().all(|b| {
            b.count > 0
                && positive(b.rpm)
                && positive(b.power_watts)
                && positive(b.torque_newtons)
                && (g.lowest_rpm - 1e-9..=g.highest_rpm + 1e-9).contains(&b.rpm)
        }))
    {
        reasons.push("EV needs a valid observed power curve");
    }
    if !stable(&g.rpm_per_kmh) {
        reasons.push("EV needs stable low-slip speed data and steering channels");
    }
    if !stable(&g.front_ratio) || !stable(&g.rear_ratio) {
        reasons.push("EV needs valid stable wheel-speed channels");
    }
    reasons
}

pub fn calculate_ev_gearing(input: &EvGearingInput) -> Option<EvGearingResult> {
    let setup = &input.setup;
    let ratios = &setup.gear_ratios;
    let valid_ratio = |n: Option<f64>| n.is_none_or(|n| positive(n) && n <= 20.0);
    let changed = input.candidate_final_drive != setup.final_drive;
    if !setup.all_forward_gears_confirmed
        || !valid_ratio(setup.final_drive)
        || !valid_ratio(input.candidate_final_drive)
        || (changed
            && (!setup.final_drive_adjustable
                || setup.final_drive.is_none()
                || input.candidate_final_drive.is_none()))
        || !(1..=10).contains(&ratios.len())
        || !ratios.iter().all(|r| valid_ratio(*r))
        || !confirmed_ratios_decreasing(ratios.iter().flatten().copied())
        || setup.gear_adjustable.len() != ratios.len()
        || input.measurements.len() != ratios.len()
    {
        return None;
    }
    let mut ordered: Vec<_> = input.measurements.iter().collect();
    ordered.sort_by_key(|g| g.gear);
    if ordered
        .iter()
        .enumerate()
        .any(|(i, g)| g.gear != i + 1 || !ready(g))
    {
        return None;
    }
    let known: Vec<_> = ordered
        .iter()
        .zip(ratios)
        .filter_map(|(g, r)| r.map(|r| g.rpm_per_kmh.mean / r))
        .collect();
    if known
        .iter()
        .any(|r| !positive(*r) || !((*r / known[0] - 1.0).abs() <= 0.05))
    {
        return None;
    }
    let scale = if changed {
        input.candidate_final_drive? / setup.final_drive?
    } else {
        1.0
    };
    if !positive(scale) {
        return None;
    }
    let envelopes = ordered
        .iter()
        .map(|g| {
            let peak = g
                .curve
                .iter()
                .filter(|b| b.count >= 3)
                .map(|b| b.power_watts)
                .fold(0.0, f64::max);
            let (power_band_start_rpm, power_band_end_rpm) = g
                .curve
                .iter()
                .filter(|b| b.count >= 3 && b.power_watts >= peak * 0.95)
                .fold(None::<(f64, f64)>, |acc, b| {
                    Some(match acc {
                        Some((lo, hi)) => (lo.min(b.rpm), hi.max(b.rpm)),
                        None => (b.rpm, b.rpm),
                    })
                })
                .unwrap_or((g.highest_rpm, g.highest_rpm));
            let cut = g.cutoff.count >= 3 && positive(g.cutoff.mean);
            let bound_rpm = if cut { g.cutoff.mean } else { g.highest_rpm };
            let scaled_rpm_per_kmh = g.rpm_per_kmh.mean * scale;
            let bound_speed_kmh = bound_rpm / scaled_rpm_per_kmh;
            if !positive(scaled_rpm_per_kmh) || !positive(bound_speed_kmh) {
                return None;
            }
            Some(EvGearEnvelope {
                gear: g.gear,
                lowest_rpm: g.lowest_rpm,
                highest_rpm: g.highest_rpm,
                power_band_start_rpm,
                power_band_end_rpm,
                peak_power_kw: peak / 1000.0,
                bound_rpm,
                bound_kind: if cut {
                    "observed-cut"
                } else {
                    "measured-range"
                }
                .into(),
                baseline_rpm_per_kmh: g.rpm_per_kmh.mean,
                bound_speed_kmh,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    Some(EvGearingResult {
        model: "ev/v1".into(),
        basis: if input.candidate_final_drive == setup.final_drive {
            "measured-baseline"
        } else {
            "ratio-preview"
        }
        .into(),
        final_drive: input.candidate_final_drive,
        gears: ratios.clone(),
        adjustability: EvAdjustability {
            final_drive: setup.final_drive_adjustable,
            gears: setup.gear_adjustable.clone(),
        },
        envelopes,
    })
}
