use super::types::*;

#[inline]
fn clamp(val: f64, min: f64, max: f64) -> f64 {
    val.max(min).min(max)
}

#[inline]
fn r1(n: f64) -> f64 {
    (n * 10.0).round() / 10.0
}

#[inline]
fn r1_finite(n: f64) -> f64 {
    let rounded = r1(n);
    if rounded.is_finite() {
        rounded
    } else if n.is_finite() {
        n
    } else {
        f64::MAX
    }
}

#[inline]
fn fwd_spring_ratio(fwd_base: f64, ref_base: f64, delta_k: f64) -> f64 {
    let (num, den) = (fwd_base + delta_k, (ref_base + delta_k).max(1.0));
    if num.is_finite() && den.is_finite() {
        (num / den).max(0.0)
    } else {
        ((fwd_base * 0.5 + delta_k * 0.5) / (ref_base * 0.5 + delta_k * 0.5).max(0.5)).max(0.0)
    }
}

/// Clamps a value to `[min, max]` and rounds to 1 decimal place when a 0.1-grid
/// point exists inside `[min, max]`, strictly guaranteeing `min <= result <= max`.
#[inline]
fn clamp_round(val: f64, min: f64, max: f64) -> f64 {
    if !min.is_finite() || !max.is_finite() {
        return val;
    }
    let (min, max) = if min <= max { (min, max) } else { (max, min) };
    // Keep even underflowed midpoints within locked subnormal intervals, then
    // apply the same decimal-grid policy as for ordinary inputs.
    let val = if val.is_nan() {
        clamp(min * 0.5 + max * 0.5, min, max)
    } else {
        val
    };
    let clamped = clamp(val, min, max);
    let rounded = r1(clamped);
    if !rounded.is_finite() {
        return clamped;
    }
    if rounded > max {
        let floored = (max * 10.0).floor() / 10.0;
        if floored.is_finite() && floored >= min && floored <= max {
            floored
        } else {
            clamped
        }
    } else if rounded < min {
        let ceiled = (min * 10.0).ceil() / 10.0;
        if ceiled.is_finite() && ceiled >= min && ceiled <= max {
            ceiled
        } else {
            clamped
        }
    } else {
        rounded
    }
}

#[cfg(test)]
mod clamp_round_tests {
    use super::clamp_round;

    #[test]
    fn nan_fallback_obeys_locked_bounds_and_decimal_grid() {
        let subnormal = f64::from_bits(1);
        assert_eq!(clamp_round(f64::NAN, subnormal, subnormal), subnormal);
        let rounded = clamp_round(f64::NAN, 0.11, 0.22);
        assert!((0.11..=0.22).contains(&rounded));
        assert_eq!(rounded, 0.2);
        assert_eq!(clamp_round(f64::NAN, 0.22, 0.11), rounded);
    }
}

/// Resolves aerodynamic downforce for front and rear axles (in kgf).
pub fn resolve_aero_downforce(params: &TuningCarParams) -> AeroDownforceResult {
    let r1 = r1_finite;
    let weight_kg = positive(params.weight, 1400.0);
    let wf = params
        .weight_distribution
        .filter(|v| v.is_finite())
        .unwrap_or(50.0)
        .clamp(1.0, 99.0);
    let wr = 100.0 - wf;
    let dt = params
        .drivetrain
        .as_deref()
        .map(Drivetrain::from_str_loose)
        .unwrap_or(Drivetrain::RWD);

    let clean_aero =
        |val: Option<f64>| -> f64 { val.filter(|v| v.is_finite() && *v > 0.0).unwrap_or(0.0) };
    let f_val = clean_aero(params.aero_downforce_front);
    let r_val = clean_aero(params.aero_downforce_rear);

    let drivetrain_modifier = match dt {
        Drivetrain::RWD => 0.82,
        _ => 1.05,
    };

    if f_val > 0.0 && r_val > 0.0 {
        return AeroDownforceResult {
            front: r1(f_val),
            rear: r1(r_val),
        };
    }

    let ratio = (wf / wr) * drivetrain_modifier;

    if f_val > 0.0 && r_val <= 0.0 {
        let derived_rear = f_val / ratio;
        return AeroDownforceResult {
            front: r1(f_val),
            rear: r1(derived_rear),
        };
    }

    if r_val > 0.0 && f_val <= 0.0 {
        let derived_front = r_val * ratio;
        return AeroDownforceResult {
            front: r1(derived_front),
            rear: r1(r_val),
        };
    }

    // Both <= 0 -> Derive from 20% of vehicle weight in lbs (converted to kgf)
    let weight_lbs = weight_kg * 2.20462;
    let total_target_kgf = if weight_lbs.is_finite() {
        (weight_lbs * 0.20) / 2.20462
    } else {
        weight_kg * 0.20
    };

    let derived_rear = total_target_kgf / (1.0 + ratio);
    let derived_front = total_target_kgf - derived_rear;

    AeroDownforceResult {
        front: r1(derived_front),
        rear: r1(derived_rear),
    }
}

pub fn get_road_awd_rear_percent(params: &TuningCarParams) -> f64 {
    let front = params
        .weight_distribution
        .filter(|v| v.is_finite())
        .unwrap_or(50.0)
        .clamp(1.0, 99.0);
    if let Some(r) = params.road_awd_rear_percent.filter(|v| v.is_finite()) {
        r.clamp(0.0, 100.0)
    } else {
        (100.0 - front + 20.0).clamp(60.0, 85.0)
    }
}

// Preserve desktop positive ranges (including sub-unit minima); zero means absent.
fn positive(value: Option<f64>, fallback: f64) -> f64 {
    value
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(fallback)
}

#[inline]
fn non_neg(v: Option<f64>) -> f64 {
    v.filter(|v| v.is_finite() && *v >= 0.0).unwrap_or(0.0)
}

fn normalize_road_inputs(params: &TuningCarParams) -> TuningCarParams {
    let mut p = params.clone();
    p.weight = Some(positive(p.weight, 1400.0));
    p.weight_distribution = Some(
        p.weight_distribution
            .filter(|v| v.is_finite())
            .unwrap_or(50.0)
            .clamp(1.0, 99.0),
    );
    p.max_hp = Some(positive(p.max_hp, 300.0));
    p.max_torque = Some(non_neg(p.max_torque));
    p.max_hp_rpm = Some(non_neg(p.max_hp_rpm));
    p.max_torque_rpm = Some(non_neg(p.max_torque_rpm));
    p.aero_efficiency = Some(
        p.aero_efficiency
            .filter(|v| v.is_finite())
            .unwrap_or(0.5)
            .clamp(0.0, 1.0),
    );
    p.aero_downforce_front = Some(non_neg(p.aero_downforce_front));
    p.aero_downforce_rear = Some(non_neg(p.aero_downforce_rear));
    p.front_tire_width = Some(positive(p.front_tire_width, 245.0));
    p.front_tire_aspect = Some(positive(p.front_tire_aspect, 40.0));
    p.front_tire_rim = Some(positive(p.front_tire_rim, 18.0));
    p.rear_tire_width = Some(positive(p.rear_tire_width, 245.0));
    p.rear_tire_aspect = Some(positive(p.rear_tire_aspect, 40.0));
    p.rear_tire_rim = Some(positive(p.rear_tire_rim, 18.0));

    let min_kf = positive(p.spring_front_min, 10.0);
    p.spring_front_min = Some(min_kf);
    p.spring_front_max = Some(positive(p.spring_front_max, 120.0).max(min_kf));

    let min_kr = positive(p.spring_rear_min, 10.0);
    p.spring_rear_min = Some(min_kr);
    p.spring_rear_max = Some(positive(p.spring_rear_max, 120.0).max(min_kr));

    let min_hf = positive(p.height_front_min, 10.0);
    p.height_front_min = Some(min_hf);
    p.height_front_max = Some(positive(p.height_front_max, 25.0).max(min_hf));

    let min_hr = positive(p.height_rear_min, 10.0);
    p.height_rear_min = Some(min_hr);
    p.height_rear_max = Some(positive(p.height_rear_max, 25.0).max(min_hr));

    p
}

fn normalize_unspecified_inputs(params: &TuningCarParams) -> TuningCarParams {
    let mut p = params.clone();
    p.weight = Some(positive(p.weight, 1400.0));
    p.weight_distribution = Some(
        p.weight_distribution
            .filter(|v| v.is_finite())
            .unwrap_or(50.0)
            .clamp(1.0, 99.0),
    );
    let min_kf = positive(p.spring_front_min, 10.0);
    p.spring_front_min = Some(min_kf);
    p.spring_front_max = Some(positive(p.spring_front_max, 120.0).max(min_kf));

    let min_kr = positive(p.spring_rear_min, 10.0);
    p.spring_rear_min = Some(min_kr);
    p.spring_rear_max = Some(positive(p.spring_rear_max, 120.0).max(min_kr));

    let min_hf = positive(p.height_front_min, 10.0);
    p.height_front_min = Some(min_hf);
    p.height_front_max = Some(positive(p.height_front_max, 25.0).max(min_hf));

    let min_hr = positive(p.height_rear_min, 10.0);
    p.height_rear_min = Some(min_hr);
    p.height_rear_max = Some(positive(p.height_rear_max, 25.0).max(min_hr));

    p
}

fn rally_calculation_inputs(params: &TuningCarParams) -> TuningCarParams {
    let mut p = params.clone();
    p.weight = Some(positive(p.weight, 1400.0));
    p.weight_distribution = Some(
        p.weight_distribution
            .filter(|v| v.is_finite())
            .unwrap_or(50.0)
            .clamp(1.0, 99.0),
    );
    p.max_hp = Some(positive(p.max_hp, 300.0));
    p.max_torque = Some(non_neg(p.max_torque));
    p.max_hp_rpm = Some(non_neg(p.max_hp_rpm));
    p.max_torque_rpm = Some(non_neg(p.max_torque_rpm));
    p.aero_downforce_front = Some(non_neg(p.aero_downforce_front));
    p.aero_downforce_rear = Some(non_neg(p.aero_downforce_rear));

    let min_kf = positive(p.spring_front_min, 10.0);
    p.spring_front_min = Some(min_kf);
    p.spring_front_max = Some(positive(p.spring_front_max, 120.0).max(min_kf));

    let min_kr = positive(p.spring_rear_min, 10.0);
    p.spring_rear_min = Some(min_kr);
    p.spring_rear_max = Some(positive(p.spring_rear_max, 120.0).max(min_kr));

    let min_hf = positive(p.height_front_min, 10.0);
    p.height_front_min = Some(min_hf);
    p.height_front_max = Some(positive(p.height_front_max, 25.0).max(min_hf));

    let min_hr = positive(p.height_rear_min, 10.0);
    p.height_rear_min = Some(min_hr);
    p.height_rear_max = Some(positive(p.height_rear_max, 25.0).max(min_hr));

    p
}

/// Calculates complete chassis tuning (ARBs, Springs, Ride Height, Damping, Differential).
pub fn calculate_chassis_tuning(
    race_goal: RaceGoal,
    car_params: &TuningCarParams,
) -> ChassisTuningResult {
    let p = match race_goal {
        RaceGoal::Road => normalize_road_inputs(car_params),
        RaceGoal::Rally | RaceGoal::DangerSign => rally_calculation_inputs(car_params),
        _ => normalize_unspecified_inputs(car_params),
    };

    let weight = positive(p.weight, 1400.0);
    let wf = p
        .weight_distribution
        .filter(|v| v.is_finite())
        .unwrap_or(50.0)
        .clamp(1.0, 99.0);
    let wr = 100.0 - wf;
    let dt = p
        .drivetrain
        .as_deref()
        .map(Drivetrain::from_str_loose)
        .unwrap_or(Drivetrain::RWD);

    let k_min_f = positive(p.spring_front_min, 10.0);
    let k_max_f = positive(p.spring_front_max, 120.0).max(k_min_f);
    let k_min_r = positive(p.spring_rear_min, 10.0);
    let k_max_r = positive(p.spring_rear_max, 120.0).max(k_min_r);

    let h_min_f = positive(p.height_front_min, 10.0);
    let h_max_f = positive(p.height_front_max, 25.0).max(h_min_f);
    let h_min_r = positive(p.height_rear_min, 10.0);
    let h_max_r = positive(p.height_rear_max, 25.0).max(h_min_r);

    let aero = resolve_aero_downforce(&p);

    let (arb_f, arb_r, spring_f, spring_r, height_f, height_r, reb_f, reb_r, bump_f, bump_r);
    let mut accel_f = 0.0;
    let mut decel_f = 0.0;
    let mut accel_r = 0.0;
    let mut decel_r = 0.0;
    let mut center_rear = 50.0;

    let click = 0.5;

    match race_goal {
        RaceGoal::Drift => {
            arb_f = 1.0 + 64.0 / 3.0;
            arb_r = arb_f * 1.2;

            spring_f = weight * (wf / 100.0) * 0.035;
            spring_r = weight * (wr / 100.0) * 0.035;

            height_f = h_min_f + 1.0 * click;
            height_r = h_min_r + 2.0 * click;

            let bounded_f = clamp(spring_f, k_min_f, k_max_f);
            let bounded_r = clamp(spring_r, k_min_r, k_max_r);
            let spring_fraction_f = if k_max_f - k_min_f > 1e-4 {
                ((bounded_f - k_min_f) / (k_max_f - k_min_f)).clamp(0.0, 1.0)
            } else {
                0.5
            };
            let spring_fraction_r = if k_max_r - k_min_r > 1e-4 {
                ((bounded_r - k_min_r) / (k_max_r - k_min_r)).clamp(0.0, 1.0)
            } else {
                0.5
            };

            reb_f = 1.0 + 19.0 * spring_fraction_f;
            reb_r = 1.0 + 19.0 * spring_fraction_r;
            bump_f = reb_f * 0.60;
            bump_r = reb_r * 0.60;

            match dt {
                Drivetrain::AWD => {
                    accel_f = 85.0;
                    decel_f = 5.0;
                    accel_r = 60.0;
                    decel_r = 15.0;
                    center_rear = 75.0;
                }
                Drivetrain::FWD => {
                    accel_f = 85.0;
                    decel_f = 5.0;
                }
                Drivetrain::RWD => {
                    accel_r = 90.0;
                    decel_r = 15.0;
                }
            }
        }
        RaceGoal::Rally | RaceGoal::DangerSign => {
            let base_arb_f = 64.0 * (wf / 100.0) + 1.0;
            let base_arb_r = 64.0 * (wr / 100.0) + 1.0;
            let is_cross_country =
                race_goal == RaceGoal::Rally && p.rally_profile == Some(RallyProfile::CrossCountry);

            arb_f = base_arb_f
                * if is_cross_country {
                    0.38
                } else if race_goal == RaceGoal::Rally {
                    0.32
                } else {
                    0.35
                };
            arb_r = base_arb_r
                * if is_cross_country {
                    0.46
                } else if race_goal == RaceGoal::Rally {
                    0.32
                } else {
                    0.35
                };

            let spring_scale = if is_cross_country { 0.85 } else { 0.65 };
            spring_f = k_min_f + (k_max_f - k_min_f) * (wf / 100.0) * spring_scale;
            spring_r = k_min_r + (k_max_r - k_min_r) * (wr / 100.0) * spring_scale;

            let h_fraction = if is_cross_country || race_goal == RaceGoal::DangerSign {
                1.0
            } else {
                0.85
            };
            height_f = h_min_f + h_fraction * (h_max_f - h_min_f);
            height_r = h_min_r + h_fraction * (h_max_r - h_min_r);

            let rebound_scale = if is_cross_country { 1.10 } else { 1.0 };
            reb_f = (14.0 * (wf / 100.0) + 1.0) * rebound_scale;
            reb_r = (14.0 * (wr / 100.0) + 1.0) * rebound_scale;
            let bump_ratio = if is_cross_country { 0.50 } else { 0.40 };
            bump_f = reb_f * bump_ratio;
            bump_r = reb_r * bump_ratio;

            let lock_boost = if is_cross_country { 10.0 } else { 0.0 };
            match dt {
                Drivetrain::AWD => {
                    accel_f = 40.0 + lock_boost;
                    decel_f = 10.0 + lock_boost;
                    accel_r = 80.0 + lock_boost;
                    decel_r = 25.0 + lock_boost;
                    center_rear = if is_cross_country { 55.0 } else { 65.0 };
                }
                Drivetrain::FWD => {
                    accel_f = 60.0 + lock_boost;
                    decel_f = 15.0 + if is_cross_country { 5.0 } else { 0.0 };
                }
                Drivetrain::RWD => {
                    accel_r = 75.0 + lock_boost;
                    decel_r = 25.0 + if is_cross_country { 5.0 } else { 0.0 };
                }
            }
        }
        RaceGoal::Drag => match dt {
            Drivetrain::FWD => {
                arb_f = 55.0;
                arb_r = 65.0;
                spring_f = k_min_f + 0.15 * (k_max_f - k_min_f);
                spring_r = k_min_r + 0.25 * (k_max_r - k_min_r);
                height_f = h_min_f;
                height_r = h_max_r;
                reb_f = 8.0;
                bump_f = 12.0;
                reb_r = 8.0;
                bump_r = 10.0;
                accel_f = 85.0;
                decel_f = 0.0;
            }
            Drivetrain::RWD => {
                arb_f = 65.0;
                arb_r = 65.0;
                spring_f = k_min_f + 0.20 * (k_max_f - k_min_f);
                spring_r = k_min_r + 0.20 * (k_max_r - k_min_r);
                height_f = h_max_f;
                height_r = h_max_r;
                reb_f = 3.0;
                bump_f = 12.0;
                reb_r = 12.0;
                bump_r = 4.0;
                accel_r = 85.0;
                decel_r = 0.0;
            }
            Drivetrain::AWD => {
                arb_f = 65.0;
                arb_r = 65.0;
                spring_f = k_min_f + 0.20 * (k_max_f - k_min_f);
                spring_r = k_min_r + 0.20 * (k_max_r - k_min_r);
                height_f = h_max_f;
                height_r = h_max_r;
                reb_f = 3.0;
                bump_f = 12.0;
                reb_r = 12.0;
                bump_r = 4.0;
                accel_f = 85.0;
                decel_f = 0.0;
                accel_r = 65.0;
                decel_r = 10.0;
                center_rear = 75.0;
            }
        },
        RaceGoal::Road => {
            let road_front = wf / 100.0;
            let road_rear = 1.0 - road_front;

            match dt {
                Drivetrain::AWD => {
                    arb_f = (1.0 + road_front * 4.0).min(5.0);
                    arb_r = (65.0 - (100.0 - wr) * 0.3).max(50.0);
                }
                Drivetrain::FWD => {
                    arb_f = 1.0 + 32.0 * road_front;
                    arb_r = 1.0 + 64.0 * (road_rear + 0.25).min(0.80);
                }
                Drivetrain::RWD => {
                    arb_f = 64.0 * road_front + 1.0;
                    arb_r = 64.0 * road_rear + 1.0;
                }
            }

            let base_spring_f = (k_max_f - k_min_f) * road_front + k_min_f;
            let base_spring_r = (k_max_r - k_min_r) * road_rear + k_min_r;
            let delta_kf = (aero.front / 10.0) * 0.5;
            let delta_kr = (aero.rear / 25.0) * 0.5;

            if dt == Drivetrain::FWD {
                let fwd_base_f = k_min_f + (k_max_f - k_min_f) * (road_front - 0.10).max(0.10);
                let fwd_base_r = k_min_r + (k_max_r - k_min_r) * (road_rear + 0.10).min(0.90);
                spring_f = fwd_base_f + delta_kf;
                spring_r = fwd_base_r + delta_kr;
                reb_f = (19.0 * road_front + 1.0)
                    * fwd_spring_ratio(fwd_base_f, base_spring_f, delta_kf).sqrt();
                reb_r = (19.0 * road_rear + 1.0)
                    * fwd_spring_ratio(fwd_base_r, base_spring_r, delta_kr).sqrt();
            } else {
                spring_f = base_spring_f + delta_kf;
                spring_r = base_spring_r + delta_kr;
                reb_f = 19.0 * road_front + 1.0;
                reb_r = 19.0 * road_rear + 1.0;
            }

            height_f = h_min_f + 3.0 * click;
            height_r = h_min_r + 3.0 * click;

            bump_f = reb_f * 0.60;
            bump_r = reb_r * 0.60;

            match dt {
                Drivetrain::FWD => {
                    accel_f = 25.0;
                    decel_f = 5.0;
                }
                Drivetrain::RWD => {
                    accel_r = (40.0 + (wr - 50.0) * 0.5).max(40.0).min(65.0);
                    decel_r = 20.0;
                }
                Drivetrain::AWD => {
                    accel_f = 15.0;
                    decel_f = 0.0;
                    accel_r = 75.0;
                    decel_r = 15.0;
                    center_rear = get_road_awd_rear_percent(&p);
                }
            }
        }
    }

    ChassisTuningResult {
        arb: ArbResult {
            front: clamp_round(arb_f, 1.0, 65.0),
            rear: clamp_round(arb_r, 1.0, 65.0),
        },
        springs: SpringsResult {
            front: clamp_round(spring_f, k_min_f, k_max_f),
            rear: clamp_round(spring_r, k_min_r, k_max_r),
            height_f: clamp_round(height_f, h_min_f, h_max_f),
            height_r: clamp_round(height_r, h_min_r, h_max_r),
        },
        damping: DampingResult {
            rebound_f: clamp_round(reb_f, 1.0, 20.0),
            rebound_r: clamp_round(reb_r, 1.0, 20.0),
            bump_f: clamp_round(bump_f, 1.0, 20.0),
            bump_r: clamp_round(bump_r, 1.0, 20.0),
        },
        diff: DiffResult {
            accel_f: clamp_round(accel_f, 0.0, 100.0),
            decel_f: clamp_round(decel_f, 0.0, 100.0),
            accel_r: clamp_round(accel_r, 0.0, 100.0),
            decel_r: clamp_round(decel_r, 0.0, 100.0),
            center_rear: clamp_round(
                center_rear,
                if race_goal == RaceGoal::Road && dt == Drivetrain::AWD {
                    0.0
                } else {
                    10.0
                },
                if race_goal == RaceGoal::Road && dt == Drivetrain::AWD {
                    100.0
                } else {
                    90.0
                },
            ),
        },
    }
}
