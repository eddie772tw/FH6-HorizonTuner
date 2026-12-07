use std::f64::consts::PI;

fn log_ratio(pos: &[f64], neg: &[f64]) -> f64 {
    let (mut sum, mut c) = (0.0, 0.0);
    for (sign, xs) in [(1.0, pos), (-1.0, neg)] {
        for x in xs {
            let t = sign * x.ln();
            let next = sum + t;
            let (a, b) = [(t, sum), (sum, t)][(sum.abs() >= t.abs()) as usize];
            c += (a - next) + b;
            sum = next;
        }
    }
    (sum + c).exp()
}

pub fn calc_gear_speed(rpm: f64, gear_ratio: f64, final_drive: f64, tire_radius_m: f64) -> f64 {
    if !rpm.is_finite()
        || rpm <= 0.0
        || !gear_ratio.is_finite()
        || gear_ratio <= 0.0
        || !final_drive.is_finite()
        || final_drive <= 0.0
        || !tire_radius_m.is_finite()
        || tire_radius_m <= 0.0
    {
        return 0.0;
    }
    let (n1, d1) = (rpm * 2.0 * PI, gear_ratio * final_drive);
    let (n, d) = (n1 * tire_radius_m, d1 * 60.0);
    if [n1, n, d1, d, n / d].into_iter().all(f64::is_normal) {
        return n / d;
    }
    log_ratio(&[rpm, tire_radius_m, PI / 30.0], &[gear_ratio, final_drive])
}

pub fn calc_gear_rpm(speed_ms: f64, gear_ratio: f64, final_drive: f64, tire_radius_m: f64) -> f64 {
    if !speed_ms.is_finite()
        || speed_ms <= 0.0
        || !gear_ratio.is_finite()
        || gear_ratio <= 0.0
        || !final_drive.is_finite()
        || final_drive <= 0.0
        || !tire_radius_m.is_finite()
        || tire_radius_m <= 0.0
    {
        return 0.0;
    }
    let (n1, d) = (speed_ms * gear_ratio, 2.0 * PI * tire_radius_m);
    let n2 = n1 * final_drive;
    let n = n2 * 60.0;
    if [n1, n2, n, d, n / d].into_iter().all(f64::is_normal) {
        return n / d;
    }
    let a = [speed_ms, gear_ratio, final_drive, 30.0 / PI];
    log_ratio(&a, &[tire_radius_m])
}
