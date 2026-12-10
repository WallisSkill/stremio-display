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

const EDGE_SHIFT_MS: i64 = 600_000;
const EDGE_TOL_MS: i64 = 120;
const EDGE_STEP_MS: i64 = 20;
const EDGE_WIN_MS: i64 = 240_000;
const EDGE_HOP_MS: i64 = 60_000;
const EDGE_MIN: usize = 30;
const EDGE_PEAK_GAIN: f64 = 0.05;
const EDGE_SAME_MS: i64 = 300;
const SWITCH_COST: f64 = 6.0;
const SEG_MIN_CUES: usize = 12;
const SEG_MIN_GAIN: f64 = 0.08;
const SEG_MERGE_MS: i64 = 400;
const SWITCH_LOOK_CUES: usize = 12;
const SWITCH_LOOK_MS: i64 = 60_000;
const LOST_MS_PER_HIT: f64 = 500.0;
const SEEN_JUMP_COST: f64 = 1.0;
const EDGE_MIN_GAIN: f64 = 0.12;

fn near(events: &[i64], t: i64) -> bool {
    let i = events.partition_point(|&e| e < t - EDGE_TOL_MS);
    i < events.len() && events[i] <= t + EDGE_TOL_MS
}

fn votes(events: &[i64], edges: &[i64]) -> Vec<i32> {
    let n = (2 * EDGE_SHIFT_MS / EDGE_STEP_MS + 1) as usize;
    let mut diff = vec![0i32; n + 1];
    let mut mark = |(a, b): (i64, i64)| {
        let lo = (a + EDGE_SHIFT_MS + EDGE_STEP_MS - 1).div_euclid(EDGE_STEP_MS).max(0);
        let hi = (b + EDGE_SHIFT_MS).div_euclid(EDGE_STEP_MS).min(n as i64 - 1);
        if lo <= hi {
            diff[lo as usize] += 1;
            diff[hi as usize + 1] -= 1;
        }
    };
    for &x in edges {
        let from = events.partition_point(|&e| e < x - EDGE_SHIFT_MS - EDGE_TOL_MS);
        let mut open: Option<(i64, i64)> = None;
        for &e in &events[from..] {
            if e > x + EDGE_SHIFT_MS + EDGE_TOL_MS {
                break;
            }
            let span = (e - x - EDGE_TOL_MS, e - x + EDGE_TOL_MS);
            open = match open {
                Some(o) if span.0 <= o.1 => Some((o.0, o.1.max(span.1))),
                Some(o) => {
                    mark(o);
                    Some(span)
                }
                None => Some(span),
            };
        }
        if let Some(o) = open {
            mark(o);
        }
    }
    let mut acc = 0;
    diff.truncate(n);
    for v in diff.iter_mut() {
        acc += *v;
        *v = acc;
    }
    diff
}

fn peak(v: &[i32]) -> Option<(i64, i32, i32)> {
    let best = *v.iter().max()?;
    let first = v.iter().position(|&x| x == best)?;
    let last = first + v[first..].iter().take_while(|&&x| x == best).count() - 1;
    let at = (first + last) / 2;
    let near = (PEAK_MS / EDGE_STEP_MS) as usize;
    let rival = v.iter().enumerate().filter(|(i, _)| i.abs_diff(at) > near).map(|(_, &x)| x).max().unwrap_or(0);
    Some((at as i64 * EDGE_STEP_MS - EDGE_SHIFT_MS, best, rival))
}

struct Switch {
    at: i64,
    lost: i64,
    slack: i64,
}

fn switch_at(cues: &[(i64, i64)], first: usize, before: i64, after: i64) -> Switch {
    let lo = cues[first - 1].1 + before;
    let hi = cues[first].0 + after;
    let (near, far) = (before.min(after), before.max(after));
    let longest = cues.iter().map(|&(a, b)| b - a).max().unwrap_or(0);
    let from = cues.partition_point(|&(a, _)| a < lo.min(hi) - far - longest);
    let to = cues.partition_point(|&(a, _)| a <= lo.max(hi) - near);
    let around = &cues[from..to.max(from)];
    let lost = |t: i64| around.iter().map(|&(a, b)| (b.min(t - near) - a.max(t - far)).max(0)).sum::<i64>();
    if hi <= lo {
        let at = (lo + hi) / 2;
        return Switch { at, lost: lost(at), slack: 0 };
    }
    let mut best = i64::MAX;
    let mut run = (lo, lo);
    let mut open: Option<i64> = None;
    let mut longest = 0;
    let mut t = lo;
    while t <= hi {
        let cost = lost(t);
        if cost < best {
            best = cost;
            run = (t, t);
            longest = 0;
            open = Some(t);
        } else if cost == best {
            let from = *open.get_or_insert(t);
            if t - from > longest {
                longest = t - from;
                run = (from, t);
            }
        } else {
            open = None;
        }
        t += EDGE_STEP_MS;
    }
    Switch { at: (run.0 + run.1) / 2, lost: best, slack: run.1 - run.0 }
}

fn place_switches(events: &[i64], cues: &[(i64, i64)], parts: &mut [(usize, usize, i64)]) {
    let score = |k: usize, d: i64| near(events, cues[k].0 + d) as i64 + near(events, cues[k].1 + d) as i64;
    for n in 1..parts.len() {
        let (a, b) = (parts[n - 1], parts[n]);
        let from = (a.0 + 1).max(b.0.saturating_sub(SWITCH_LOOK_CUES));
        let to = (b.1 - 1).min(b.0 + SWITCH_LOOK_CUES);
        let anchor = cues[b.0].0;
        let mut best: Option<(f64, i64, usize)> = None;
        for f in from..=to {
            if (cues[f].0 - anchor).abs() > SWITCH_LOOK_MS {
                continue;
            }
            let moved: i64 = if f < b.0 { (f..b.0).map(|k| score(k, a.2) - score(k, b.2)).sum() } else { (b.0..f).map(|k| score(k, b.2) - score(k, a.2)).sum() };
            let s = switch_at(cues, f, a.2, b.2);
            let cost = moved as f64 + s.lost as f64 / LOST_MS_PER_HIT + if s.lost > 0 { SEEN_JUMP_COST } else { 0.0 };
            if best.is_none_or(|(c, slack, _)| cost < c - 1e-9 || (cost < c + 1e-9 && s.slack > slack)) {
                best = Some((cost, s.slack, f));
            }
        }
        if let Some((_, _, f)) = best {
            parts[n - 1].1 = f;
            parts[n].0 = f;
        }
    }
}

fn standout(events: &[i64], edges: &[i64], d: i64) -> f64 {
    let v = votes(events, edges);
    let at = ((d + EDGE_SHIFT_MS) / EDGE_STEP_MS).clamp(0, v.len() as i64 - 1) as usize;
    let near = (PEAK_MS / EDGE_STEP_MS) as usize;
    let here = v[at.saturating_sub(EDGE_SAME_MS as usize / EDGE_STEP_MS as usize)..=(at + EDGE_SAME_MS as usize / EDGE_STEP_MS as usize).min(v.len() - 1)].iter().copied().max().unwrap_or(0);
    let rival = v.iter().enumerate().filter(|(i, _)| i.abs_diff(at) > near).map(|(_, &x)| x).max().unwrap_or(0);
    (here - rival) as f64 / edges.len().max(1) as f64
}

fn refine(events: &[i64], edges: &[i64], d: i64) -> i64 {
    let v = votes(events, edges);
    let at = |d: i64| ((d + EDGE_SHIFT_MS) / EDGE_STEP_MS).clamp(0, v.len() as i64 - 1) as usize;
    let (lo, hi) = (at(d - EDGE_SAME_MS), at(d + EDGE_SAME_MS));
    match peak(&v[lo..=hi]) {
        Some((x, _, _)) => x + lo as i64 * EDGE_STEP_MS,
        None => d,
    }
}

fn flat(cues: &[(i64, i64)]) -> Vec<i64> {
    cues.iter().flat_map(|&(a, b)| [a, b]).collect()
}

fn candidates(events: &[i64], cues: &[(i64, i64)]) -> Vec<i64> {
    let mut out: Vec<i64> = Vec::new();
    let (Some(first), Some(end)) = (cues.first().map(|c| c.0), cues.iter().map(|c| c.1).max()) else { return out };
    let mut add = |edges: &[i64]| {
        if edges.len() < EDGE_MIN {
            return;
        }
        if let Some((d, best, rival)) = peak(&votes(events, edges)) {
            if (best - rival) as f64 / edges.len() as f64 >= EDGE_PEAK_GAIN && !out.iter().any(|&c| (c - d).abs() <= EDGE_SAME_MS) {
                out.push(d);
            }
        }
    };
    add(&flat(cues));
    let mut w = first;
    while w < end {
        let from = cues.partition_point(|c| c.0 < w);
        let to = cues.partition_point(|c| c.0 < w + EDGE_WIN_MS);
        add(&flat(&cues[from..to]));
        w += EDGE_HOP_MS;
    }
    out
}

fn path(hits: &[Vec<u8>], k: usize) -> Vec<usize> {
    let n = hits.len();
    let mut dp: Vec<f64> = hits[0].iter().map(|&h| 2.0 - h as f64).collect();
    let mut back: Vec<Vec<usize>> = Vec::with_capacity(n);
    for row in &hits[1..] {
        let m = (0..k).min_by(|&a, &b| dp[a].total_cmp(&dp[b])).unwrap_or(0);
        let mut next = Vec::with_capacity(k);
        let mut from = Vec::with_capacity(k);
        for j in 0..k {
            let (cost, src) = if dp[j] <= dp[m] + SWITCH_COST { (dp[j], j) } else { (dp[m] + SWITCH_COST, m) };
            next.push(cost + 2.0 - row[j] as f64);
            from.push(src);
        }
        dp = next;
        back.push(from);
    }
    let mut j = (0..k).min_by(|&a, &b| dp[a].total_cmp(&dp[b])).unwrap_or(0);
    let mut out = vec![j; n];
    for i in (1..n).rev() {
        j = back[i - 1][j];
        out[i - 1] = j;
    }
    out
}

fn runs(choice: &[usize]) -> Vec<(usize, usize, usize)> {
    let mut out: Vec<(usize, usize, usize)> = Vec::new();
    for (i, &k) in choice.iter().enumerate() {
        match out.last_mut() {
            Some(r) if r.2 == k => r.1 = i + 1,
            _ => out.push((i, i + 1, k)),
        }
    }
    out
}

struct EdgeFit {
    speed: f64,
    segments: Vec<(i64, i64)>,
    hit: f64,
    chance: f64,
}

fn fit_edges(events: &[i64], target: &[(i64, i64)], ratio: f64) -> Option<EdgeFit> {
    let mut cues: Vec<(i64, i64)> = target
        .iter()
        .map(|&(a, b)| ((a as f64 * ratio).round() as i64, (b as f64 * ratio).round() as i64))
        .filter(|(a, b)| b > a)
        .collect();
    cues.sort_unstable();
    let all = flat(&cues);
    if all.len() < EDGE_MIN {
        return None;
    }
    let total = votes(events, &all);
    let chance = total.iter().map(|&v| v as f64).sum::<f64>() / total.len() as f64 / all.len() as f64;
    let cands = candidates(events, &cues);
    if cands.is_empty() {
        return None;
    }
    let hits: Vec<Vec<u8>> = cues.iter().map(|&(a, b)| cands.iter().map(|&d| near(events, a + d) as u8 + near(events, b + d) as u8).collect()).collect();
    let mut choice = path(&hits, cands.len());
    loop {
        let segs = runs(&choice);
        if segs.len() < 2 {
            break;
        }
        let rate = |s: &(usize, usize, usize)| hits[s.0..s.1].iter().map(|h| h[s.2] as f64).sum::<f64>() / (2 * (s.1 - s.0)) as f64;
        let weak = segs
            .iter()
            .enumerate()
            .filter(|(_, s)| s.1 - s.0 < SEG_MIN_CUES || rate(s) < chance + SEG_MIN_GAIN || standout(events, &flat(&cues[s.0..s.1]), cands[s.2]) < EDGE_PEAK_GAIN)
            .min_by(|a, b| rate(a.1).total_cmp(&rate(b.1)));
        let Some((i, s)) = weak else { break };
        let score = |k: usize| hits[s.0..s.1].iter().map(|h| h[k] as u32).sum::<u32>();
        let options = [i.checked_sub(1).map(|p| segs[p].2), segs.get(i + 1).map(|n| n.2)];
        let Some(k) = options.into_iter().flatten().max_by_key(|&k| score(k)) else { break };
        choice[s.0..s.1].iter_mut().for_each(|c| *c = k);
    }
    let segs = runs(&choice);
    let mut parts: Vec<(usize, usize, i64)> = Vec::new();
    for s in &segs {
        let d = refine(events, &flat(&cues[s.0..s.1]), cands[s.2]);
        match parts.last_mut() {
            Some(p) if (p.2 - d).abs() < SEG_MERGE_MS => *p = (p.0, s.1, refine(events, &flat(&cues[p.0..s.1]), p.2)),
            _ => parts.push((s.0, s.1, d)),
        }
    }
    place_switches(events, &cues, &mut parts);
    let hit = parts.iter().map(|p| cues[p.0..p.1].iter().map(|&(a, b)| near(events, a + p.2) as u32 + near(events, b + p.2) as u32).sum::<u32>()).sum::<u32>() as f64 / all.len() as f64;
    let segments = parts
        .iter()
        .enumerate()
        .map(|(n, p)| {
            let at = if n == 0 { 0 } else { switch_at(&cues, p.0, parts[n - 1].2, p.2).at };
            (at, p.2)
        })
        .collect();
    Some(EdgeFit { speed: ratio, segments, hit, chance })
}

pub fn judge_edges(events: &[i64], target: &[(i64, i64)]) -> Value {
    let plain = fit_edges(events, target, 1.0);
    let other = RATIOS[1..].iter().filter_map(|&r| fit_edges(events, target, r)).max_by(|a, b| a.hit.total_cmp(&b.hit));
    let best = match (plain, other) {
        (Some(p), Some(o)) if o.hit > p.hit + RATIO_GAIN => Some(o),
        (Some(p), _) => Some(p),
        (None, o) => o,
    };
    match best {
        Some(f) => json!({
            "speed": f.speed,
            "delay": f.segments[0].1 as f64 / 1000.0,
            "segments": f.segments.iter().map(|&(at, d)| json!([at as f64 / 1000.0, d as f64 / 1000.0])).collect::<Vec<_>>(),
            "corr": (f.hit * 1000.0).round() / 1000.0,
            "margin": ((f.hit - f.chance) * 1000.0).round() / 1000.0,
            "sure": f.hit - f.chance >= EDGE_MIN_GAIN,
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

    fn edge_events(film: &[(i64, i64)]) -> Vec<i64> {
        let mut e = flat(film);
        e.sort_unstable();
        e
    }

    #[test]
    fn edges_follow_a_cut_that_shifts_partway() {
        let sub = cues(7, 900);
        let cut = (450..).find(|&i| sub[i].0 - sub[i - 1].1 >= 3_500).unwrap();
        let film: Vec<_> = sub.iter().enumerate().map(|(i, &(a, b))| if i < cut { (a + 1_200, b + 1_200) } else { (a + 4_000, b + 4_000) }).collect();
        let v = judge_edges(&edge_events(&film), &sub);
        assert_eq!(v["sure"], true, "{v}");
        let segs = v["segments"].as_array().unwrap();
        assert_eq!(segs.len(), 2, "{v}");
        assert!((segs[0][1].as_f64().unwrap() - 1.2).abs() <= 0.04, "{v}");
        assert!((segs[1][1].as_f64().unwrap() - 4.0).abs() <= 0.04, "{v}");
        let at = (segs[1][0].as_f64().unwrap() * 1000.0).round() as i64;
        assert!(at - 4_000 >= sub[cut - 1].1 && at - 1_200 <= sub[cut].0, "switch at {at} replays or skips text: {v}");
    }

    #[test]
    fn edges_keep_one_delay_for_a_matching_release() {
        let film = cues(8, 900);
        let sub: Vec<_> = film.iter().map(|&(a, b)| (a + 700, b + 700)).collect();
        let v = judge_edges(&edge_events(&film), &sub);
        assert_eq!(v["sure"], true, "{v}");
        assert_eq!(v["segments"].as_array().unwrap().len(), 1, "{v}");
        assert!((v["delay"].as_f64().unwrap() + 0.7).abs() <= 0.04, "{v}");
    }

    #[test]
    fn edges_reject_an_unrelated_subtitle() {
        let v = judge_edges(&edge_events(&cues(3, 900)), &cues(99, 900));
        assert_eq!(v["sure"], false, "{v}");
    }

    #[test]
    fn edges_find_a_release_that_cut_minutes_of_opening() {
        let sub = cues(21, 300);
        let cut = 148_600;
        let end = sub[260].1;
        let mut x = 5u64;
        let mut jitter = || {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (x >> 40) as i64 % 161 - 80
        };
        let film: Vec<_> = sub
            .iter()
            .enumerate()
            .filter(|&(i, &(a, b))| a >= cut && b <= end && i % 5 != 0)
            .map(|(_, &(a, b))| (a - cut + jitter(), b - cut + jitter()))
            .collect();
        let v = judge_edges(&edge_events(&film), &sub);
        assert_eq!(v["sure"], true, "{v}");
        assert!((v["delay"].as_f64().unwrap() + cut as f64 / 1000.0).abs() <= 0.1, "{v}");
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
