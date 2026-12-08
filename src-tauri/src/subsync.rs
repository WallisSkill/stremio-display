use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::Mutex;

pub const MIN_COVER_MS: i64 = 20_000;
pub const MIN_REF_CUES: usize = 8;
const FEW_CUES: usize = 12;
const FEW_CUES_MARGIN: f64 = 0.35;
const STEP_MS: i64 = 10;
const MAX_SHIFT_MS: i64 = 30_000;
const GAP_MS: i64 = 1_500;
const PEAK_MS: i64 = 1_500;
const MIN_MARGIN: f64 = 0.15;
const MIN_CORR: f64 = 0.65;
const RATIO_SPAN_MS: i64 = 600_000;
const RATIO_GAIN: f64 = 0.02;
const RATIOS: [f64; 7] = [
    1.0,
    24.0 / (24000.0 / 1001.0),
    (24000.0 / 1001.0) / 24.0,
    25.0 / 24.0,
    24.0 / 25.0,
    25.0 / (24000.0 / 1001.0),
    (24000.0 / 1001.0) / 25.0,
];

#[derive(Default)]
struct Capture {
    on: bool,
    cues: BTreeMap<i64, i64>,
    spans: Vec<(i64, i64)>,
    last: Option<i64>,
}

static CAPTURE: Mutex<Option<Capture>> = Mutex::new(None);

pub fn reset() {
    *CAPTURE.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

pub fn listen(on: bool) {
    let mut cap = CAPTURE.lock().unwrap_or_else(|e| e.into_inner());
    if on {
        cap.get_or_insert_with(Capture::default).on = true;
    } else if let Some(c) = cap.as_mut() {
        c.on = false;
        c.last = None;
    }
}

pub fn listening() -> bool {
    CAPTURE.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|c| c.on)
}

pub fn sample(raw_pos: Option<f64>, start: Option<f64>, end: Option<f64>) {
    let mut cap = CAPTURE.lock().unwrap_or_else(|e| e.into_inner());
    let Some(c) = cap.as_mut().filter(|c| c.on) else { return };
    let Some(pos) = raw_pos.filter(|p| p.is_finite() && *p >= 0.0) else {
        c.last = None;
        return;
    };
    let ms = (pos * 1000.0).round() as i64;
    if let (Some(a), Some(b)) = (start, end) {
        if a.is_finite() && b.is_finite() && b > a && a >= 0.0 {
            let a = (a * 1000.0).round() as i64;
            let b = (b * 1000.0).round() as i64;
            let e = c.cues.entry(a).or_insert(b);
            *e = (*e).max(b);
        }
    }
    match c.last {
        Some(prev) if ms >= prev && ms - prev <= GAP_MS => {
            if let Some(span) = c.spans.last_mut() {
                span.1 = span.1.max(ms);
            }
        }
        _ => c.spans.push((ms, ms)),
    }
    c.last = Some(ms);
}

pub struct Reference {
    pub cues: Vec<(i64, i64)>,
    pub spans: Vec<(i64, i64)>,
}

impl Reference {
    pub fn covered_ms(&self) -> i64 {
        self.spans.iter().map(|(a, b)| b - a).sum()
    }

    pub fn ready(&self) -> bool {
        self.covered_ms() >= MIN_COVER_MS && self.cues.len() >= MIN_REF_CUES
    }
}

pub fn whole(cues: &[(i64, i64)]) -> Reference {
    let cues = merge(cues.iter().copied().filter(|(a, b)| b > a).collect());
    let spans = match (cues.first(), cues.last()) {
        (Some(f), Some(l)) => vec![(f.0, l.1)],
        _ => vec![],
    };
    Reference { cues, spans }
}

pub fn reference() -> Reference {
    let cap = CAPTURE.lock().unwrap_or_else(|e| e.into_inner());
    let Some(c) = cap.as_ref() else { return Reference { cues: vec![], spans: vec![] } };
    let spans = merge(c.spans.iter().copied().filter(|(a, b)| b > a).collect());
    let cues = clip(&merge(c.cues.iter().map(|(&a, &b)| (a, b)).collect()), &spans);
    Reference { cues, spans }
}

fn merge(mut list: Vec<(i64, i64)>) -> Vec<(i64, i64)> {
    list.sort_unstable();
    let mut out: Vec<(i64, i64)> = Vec::with_capacity(list.len());
    for (a, b) in list {
        match out.last_mut() {
            Some(last) if a <= last.1 => last.1 = last.1.max(b),
            _ => out.push((a, b)),
        }
    }
    out
}

fn clip(cues: &[(i64, i64)], spans: &[(i64, i64)]) -> Vec<(i64, i64)> {
    let mut out = Vec::new();
    for &(a, b) in cues {
        for &(s, e) in spans {
            let (x, y) = (a.max(s), b.min(e));
            if y > x {
                out.push((x, y));
            }
        }
    }
    out
}

struct Curve {
    lo: i64,
    vals: Vec<f64>,
    base: f64,
    slope: f64,
}

impl Curve {
    fn new(lo: i64, hi: i64) -> Curve {
        Curve { lo, vals: vec![0.0; ((hi - lo) / STEP_MS + 3) as usize], base: 0.0, slope: 0.0 }
    }

    fn kink(&mut self, at: i64, w: f64) {
        if at < self.lo {
            self.base += w * (self.lo - at) as f64;
            self.slope += w;
            return;
        }
        let i = ((at - self.lo) as f64 / STEP_MS as f64).round() as usize;
        if i < self.vals.len() {
            self.vals[i] += w;
        }
    }

    fn add_overlap(&mut self, fixed: (i64, i64), moving: (i64, i64)) {
        let (a, b) = fixed;
        let (c, e) = moving;
        let l1 = b - a;
        let l2 = e - c;
        let d1 = a - e;
        self.kink(d1, 1.0);
        self.kink(d1 + l1.min(l2), -1.0);
        self.kink(d1 + l1.max(l2), -1.0);
        self.kink(d1 + l1 + l2, 1.0);
    }

    fn integrate(mut self) -> Vec<f64> {
        let mut slope = self.slope;
        let mut acc = self.base;
        for v in self.vals.iter_mut() {
            slope += *v;
            *v = acc;
            acc += slope * STEP_MS as f64;
        }
        self.vals
    }
}

fn overlaps(fixed: &[(i64, i64)], moving: &[(i64, i64)], lo: i64, hi: i64) -> Vec<f64> {
    let mut curve = Curve::new(lo, hi);
    let longest = moving.iter().map(|(a, b)| b - a).max().unwrap_or(0);
    for &(a, b) in fixed {
        let from = moving.partition_point(|&(c, _)| c < a - hi - longest);
        for &(c, e) in &moving[from..] {
            if c + lo >= b {
                break;
            }
            if e + hi <= a {
                continue;
            }
            curve.add_overlap((a, b), (c, e));
        }
    }
    let mut v = curve.integrate();
    v.truncate(((hi - lo) / STEP_MS + 1) as usize);
    v
}

#[derive(Debug, Clone, Copy)]
pub struct Fit {
    pub speed: f64,
    pub delay_ms: f64,
    pub corr: f64,
    pub margin: f64,
}

fn fit_ratio(reference: &Reference, target: &[(i64, i64)], ratio: f64) -> Option<Fit> {
    let mut scaled: Vec<(i64, i64)> = target
        .iter()
        .map(|&(a, b)| ((a as f64 * ratio).round() as i64, (b as f64 * ratio).round() as i64))
        .filter(|(a, b)| b > a)
        .collect();
    scaled.sort_unstable();
    if scaled.is_empty() {
        return None;
    }
    let first = reference.spans.first()?.0;
    let last = reference.spans.last()?.1;
    let center = (first + last) as f64 / 2.0;
    let mid = (center * (1.0 - ratio)).round() as i64;
    let mid = mid - mid.rem_euclid(STEP_MS);
    let lo = mid - MAX_SHIFT_MS;
    let hi = mid + MAX_SHIFT_MS;
    let shared = overlaps(&reference.cues, &scaled, lo, hi);
    let inside = overlaps(&reference.spans, &scaled, lo, hi);
    let cover = reference.covered_ms() as f64;
    let heard: f64 = reference.cues.iter().map(|&(a, b)| (b - a) as f64).sum();
    if cover <= 0.0 || heard <= 0.0 || heard >= cover {
        return None;
    }
    let pa = heard / cover;
    let scores: Vec<f64> = shared
        .iter()
        .zip(&inside)
        .map(|(&o, &b)| {
            let pb = b / cover;
            if pb <= 0.0 || pb >= 1.0 {
                return 0.0;
            }
            (o / cover - pa * pb) / (pa * (1.0 - pa) * pb * (1.0 - pb)).sqrt()
        })
        .collect();
    let (best_i, best) = scores.iter().copied().enumerate().max_by(|a, b| a.1.total_cmp(&b.1))?;
    let near = (PEAK_MS / STEP_MS) as usize;
    let rival = scores
        .iter()
        .enumerate()
        .filter(|(i, _)| i.abs_diff(best_i) > near)
        .map(|(_, &v)| v)
        .fold(f64::MIN, f64::max);
    let margin = if rival == f64::MIN { 0.0 } else { best - rival };
    Some(Fit { speed: ratio, delay_ms: (lo + best_i as i64 * STEP_MS) as f64, corr: best, margin })
}

pub fn align(reference: &Reference, target: &[(i64, i64)]) -> Option<Fit> {
    let plain = fit_ratio(reference, target, 1.0)?;
    let first = reference.spans.first().map(|s| s.0).unwrap_or(0);
    let last = reference.spans.last().map(|s| s.1).unwrap_or(0);
    if last - first < RATIO_SPAN_MS {
        return Some(plain);
    }
    let best = RATIOS[1..]
        .iter()
        .filter_map(|&r| fit_ratio(reference, target, r))
        .max_by(|a, b| a.corr.total_cmp(&b.corr));
    Some(match best {
        Some(f) if f.corr > plain.corr + RATIO_GAIN => f,
        _ => plain,
    })
}

pub fn judge(reference: &Reference, target: &[(i64, i64)]) -> Value {
    match align(reference, target) {
        Some(f) => json!({
            "speed": f.speed,
            "delay": f.delay_ms / 1000.0,
            "corr": (f.corr * 1000.0).round() / 1000.0,
            "margin": (f.margin * 1000.0).round() / 1000.0,
            "sure": f.corr >= MIN_CORR && f.margin >= if reference.cues.len() < FEW_CUES { FEW_CUES_MARGIN } else { MIN_MARGIN },
        }),
        None => json!({ "sure": false }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cues(seed: u64, count: usize) -> Vec<(i64, i64)> {
        let mut x = seed;
        let mut t = 2_000i64;
        (0..count)
            .map(|_| {
                x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                let gap = 300 + (x >> 33) as i64 % 4_000;
                let len = 800 + (x >> 20) as i64 % 2_500;
                t += gap;
                let cue = (t, t + len);
                t += len;
                cue
            })
            .collect()
    }

    fn heard(all: &[(i64, i64)], from: i64, to: i64) -> Reference {
        Reference { cues: all.iter().copied().filter(|&(a, b)| b > from && a < to).collect(), spans: vec![(from, to)] }
    }

    #[test]
    fn finds_a_plain_shift() {
        let film = cues(7, 900);
        let sub: Vec<_> = film.iter().map(|&(a, b)| (a - 2_340, b - 2_340)).collect();
        let f = align(&heard(&film, 300_000, 420_000), &sub).unwrap();
        assert_eq!(f.speed, 1.0);
        assert!((f.delay_ms - 2_340.0).abs() <= 20.0, "{f:?}");
        assert!(f.margin >= MIN_MARGIN && f.corr > 0.8, "{f:?}");
    }

    #[test]
    fn finds_a_frame_rate_stretch_over_a_long_watch() {
        let film = cues(11, 1500);
        let r = 24.0 / (24000.0 / 1001.0);
        let sub: Vec<_> = film.iter().map(|&(a, b)| (((a as f64 - 800.0) / r) as i64, ((b as f64 - 800.0) / r) as i64)).collect();
        let f = align(&heard(&film, 600_000, 1_500_000), &sub).unwrap();
        assert!((f.speed - r).abs() < 1e-9, "{f:?}");
        assert!((f.delay_ms - 800.0).abs() <= 30.0, "{f:?}");
    }

    #[test]
    fn short_watch_keeps_speed_and_fits_locally() {
        let film = cues(5, 1500);
        let r = 24.0 / (24000.0 / 1001.0);
        let sub: Vec<_> = film.iter().map(|&(a, b)| ((a as f64 / r) as i64, (b as f64 / r) as i64)).collect();
        let at = 3_000_000;
        let f = align(&heard(&film, at, at + 90_000), &sub).unwrap();
        assert_eq!(f.speed, 1.0);
        let expected = at as f64 * (1.0 - 1.0 / r);
        assert!((f.delay_ms - expected).abs() <= 120.0, "{f:?} vs {expected}");
    }

    #[test]
    fn unrelated_subtitle_is_not_sure() {
        let film = cues(3, 900);
        let other = cues(99, 900);
        let v = judge(&heard(&film, 200_000, 320_000), &other);
        assert_eq!(v["sure"], false, "{v}");
    }

    #[test]
    fn capture_builds_spans_and_cues() {
        reset();
        listen(true);
        let mut t = 10.0;
        while t < 80.0 {
            let cue = if (t as i64) % 4 < 2 { (Some((t as i64 - (t as i64) % 4) as f64), Some((t as i64 - (t as i64) % 4 + 2) as f64)) } else { (None, None) };
            sample(Some(t), cue.0, cue.1);
            t += 0.25;
        }
        sample(Some(500.0), None, None);
        sample(Some(500.25), None, None);
        let r = reference();
        assert_eq!(r.spans.len(), 2);
        assert!((r.spans[0].1 - r.spans[0].0 - 69_750).abs() <= 1);
        assert!(r.cues.len() >= 17);
        listen(false);
        reset();
    }
}
