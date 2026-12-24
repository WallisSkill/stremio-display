const HEAD_BYTES = 65536;
const HEADER_BYTES = 16;
const MAX_TRACKS_BYTES = 1 << 20;
const MAX_CUES_BYTES = 16 << 20;
const TIMEOUT_MS = 25000;
const MIN_SHOWN_MS = 200;
const MIN_TRACK_CUES = 50;
const MAX_SAME_DURATION = 0.5;

const EBML = 0x1A45DFA3;
const SEGMENT = 0x18538067;
const SEEK_HEAD = 0x114D9B74;
const SEEK = 0x4DBB;
const SEEK_ID = 0x53AB;
const SEEK_POS = 0x53AC;
const INFO = 0x1549A966;
const TIMESTAMP_SCALE = 0x2AD7B1;
const TRACKS = 0x1654AE6B;
const TRACK_ENTRY = 0xAE;
const TRACK_NUMBER = 0xD7;
const TRACK_TYPE = 0x83;
const NAME = 0x536E;
const FLAG_FORCED = 0x55AA;
const CUES = 0x1C53BB6B;
const CUE_POINT = 0xBB;
const CUE_TIME = 0xB3;
const CUE_TRACK_POSITIONS = 0xB7;
const CUE_TRACK = 0xF7;
const CUE_DURATION = 0xB2;
const CLUSTER = 0x1F43B675;
const SUBTITLE_TYPE = 17;

function header(b, at) {
  if (at >= b.length) return null;
  const idLen = Math.clz32(b[at]) - 23;
  if (idLen > 4 || at + idLen >= b.length) return null;
  let id = 0;
  for (let k = 0; k < idLen; k++) id = id * 256 + b[at + k];
  const from = at + idLen;
  const len = Math.clz32(b[from]) - 23;
  if (len > 8 || from + len > b.length) return null;
  let size = b[from] & (0xFF >> len);
  let unknown = size === 0xFF >> len;
  for (let k = 1; k < len; k++) {
    size = size * 256 + b[from + k];
    unknown = unknown && b[from + k] === 0xFF;
  }
  return { id, data: from + len, size: unknown ? null : size };
}

function* children(b, from = 0) {
  let i = from;
  while (i < b.length) {
    const e = header(b, i);
    if (!e) return;
    yield e;
    if (e.size == null) return;
    i = e.data + e.size;
  }
}

const body = (b, e) => b.subarray(e.data, e.size == null ? b.length : Math.min(b.length, e.data + e.size));

function uint(b) {
  let v = 0;
  for (let i = 0; i < b.length && i < 8; i++) v = v * 256 + b[i];
  return v;
}

function text(b) {
  return new TextDecoder().decode(b).replace(/\0+$/, "");
}

async function readRange(url, start, len) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Range: `bytes=${start}-${start + len - 1}` }, signal: stop.signal });
    if (!res.ok || (start > 0 && res.status !== 206)) throw new Error(`no range support: ${res.status}`);
    const reader = res.body.getReader();
    const out = new Uint8Array(len);
    let n = 0;
    while (n < len) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, len - n);
      out.set(part, n);
      n += part.length;
    }
    reader.cancel().catch(() => {});
    return out.subarray(0, n);
  } finally {
    clearTimeout(timer);
  }
}

async function element(read, at, want, limit) {
  const e = header(await read(at, HEADER_BYTES), 0);
  if (!e || e.id !== want || e.size == null || e.size > limit) throw new Error("bad element");
  return read(at + e.data, e.size);
}

function parseTracks(b) {
  const out = [];
  for (const e of children(b)) {
    if (e.id !== TRACK_ENTRY) continue;
    const entry = body(b, e);
    const t = { number: 0, name: "", forced: false, cues: [] };
    let kind = 0;
    for (const c of children(entry)) {
      const v = body(entry, c);
      if (c.id === TRACK_NUMBER) t.number = uint(v);
      else if (c.id === TRACK_TYPE) kind = uint(v);
      else if (c.id === NAME) t.name = text(v);
      else if (c.id === FLAG_FORCED) t.forced = uint(v) !== 0;
    }
    if (kind === SUBTITLE_TYPE) out.push(t);
  }
  return out;
}

function parseCues(b, scale, tracks) {
  const byNumber = new Map(tracks.map((t) => [t.number, t]));
  const ms = (ticks) => Math.round((ticks * scale) / 1e6);
  for (const e of children(b)) {
    if (e.id !== CUE_POINT) continue;
    const p = body(b, e);
    let time = null;
    for (const c of children(p)) {
      if (c.id === CUE_TIME) time = uint(body(p, c));
      if (c.id !== CUE_TRACK_POSITIONS || time == null) continue;
      const pos = body(p, c);
      let track = null, dur = null;
      for (const d of children(pos)) {
        if (d.id === CUE_TRACK) track = uint(body(pos, d));
        else if (d.id === CUE_DURATION) dur = uint(body(pos, d));
      }
      const hit = byNumber.get(track);
      if (hit) hit.cues.push([ms(time), dur == null ? null : ms(dur)]);
    }
  }
}

async function subtitleTracks(read) {
  const head = await read(0, HEAD_BYTES);
  if (header(head, 0)?.id !== EBML) throw new Error("not a Matroska file");
  const seg = [...children(head)].find((e) => e.id === SEGMENT);
  if (!seg) throw new Error("no segment");
  const at = {};
  let scale = 1000000;
  let tracks = null;
  const seek = (b) => {
    for (const e of children(b)) {
      if (e.id !== SEEK) continue;
      const s = body(b, e);
      let id = null, pos = null;
      for (const c of children(s)) {
        if (c.id === SEEK_ID) id = uint(body(s, c));
        else if (c.id === SEEK_POS) pos = seg.data + uint(body(s, c));
      }
      if (id != null && pos != null && at[id] == null) at[id] = pos;
    }
  };
  for (const e of children(head, seg.data)) {
    if (e.size == null || e.data + e.size > head.length || e.id === CLUSTER) break;
    const b = body(head, e);
    if (e.id === SEEK_HEAD) seek(b);
    else if (e.id === TRACKS) tracks = parseTracks(b);
    else if (e.id === INFO) for (const c of children(b)) if (c.id === TIMESTAMP_SCALE) scale = uint(body(b, c));
  }
  if (at[CUES] == null && at[SEEK_HEAD] != null) seek(await element(read, at[SEEK_HEAD], SEEK_HEAD, MAX_TRACKS_BYTES));
  if (!tracks) {
    if (at[TRACKS] == null) throw new Error("no track list");
    tracks = parseTracks(await element(read, at[TRACKS], TRACKS, MAX_TRACKS_BYTES));
  }
  if (!tracks.length) return tracks;
  if (at[CUES] == null) throw new Error("no index");
  parseCues(await element(read, at[CUES], CUES, MAX_CUES_BYTES), scale, tracks);
  return tracks;
}

function trackEdges(t) {
  const count = new Map();
  let known = 0;
  for (const [, d] of t.cues) if (d != null && d >= MIN_SHOWN_MS) { count.set(d, (count.get(d) || 0) + 1); known++; }
  const most = Math.max(0, ...count.values());
  const ends = known > 0 && (known < MIN_TRACK_CUES || most < known * MAX_SAME_DURATION);
  const out = new Set();
  for (const [a, d] of t.cues) {
    out.add(a);
    if (ends && d != null && d >= MIN_SHOWN_MS) out.add(a + d);
  }
  return Int32Array.from(out).sort();
}

export async function filmEdges(url, read = (start, len) => readRange(url, start, len)) {
  const seen = new Set();
  return (await subtitleTracks(read))
    .filter((t) => !t.forced && !/forced/i.test(t.name) && t.cues.length >= MIN_TRACK_CUES)
    .map(trackEdges)
    .sort((a, b) => b.length - a.length)
    .filter((e) => { const k = e.join(); return !seen.has(k) && seen.add(k); });
}

const R = 24000 / 1001;
const RATIOS = [24 / R, R / 24, 25 / 24, 24 / 25, 25 / R, R / 25];
const RATIO_GAIN = 0.02;
const PEAK_MS = 1500;
const EDGE_SHIFT_MS = 600000;
const EDGE_TOL_MS = 120;
const EDGE_STEP_MS = 20;
const EDGE_MIN = 30;
const EDGE_PEAK_GAIN = 0.05;
const WINDOWS = [[240000, 60000, EDGE_MIN, EDGE_PEAK_GAIN], [75000, 25000, 20, 0.25]];
const SHORT_SEG_EDGES = 80;
const SHORT_SEG_GAIN = 0.1;
const EDGE_SAME_MS = 300;
const SWITCH_COST = 6;
const SWITCH_STEP_MS = 100;
const SEG_MIN_CUES = 12;
const SEG_MIN_GAIN = 0.08;
const SEG_MERGE_MS = 400;
const EDGE_MIN_GAIN = 0.12;
const SLOTS = (2 * EDGE_SHIFT_MS) / EDGE_STEP_MS + 1;
const NEAR_SLOTS = PEAK_MS / EDGE_STEP_MS;

function lower(n, before) {
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (before(mid)) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function near(events, t) {
  const i = lower(events.length, (k) => events[k] < t - EDGE_TOL_MS);
  return i < events.length && events[i] <= t + EDGE_TOL_MS ? 1 : 0;
}

function votes(events, edges) {
  const v = new Int32Array(SLOTS + 1);
  const mark = (a, b) => {
    const lo = Math.max(0, Math.ceil((a + EDGE_SHIFT_MS) / EDGE_STEP_MS));
    const hi = Math.min(SLOTS - 1, Math.floor((b + EDGE_SHIFT_MS) / EDGE_STEP_MS));
    if (lo <= hi) { v[lo]++; v[hi + 1]--; }
  };
  for (const x of edges) {
    let a = 0, b = 0, open = false;
    for (let i = lower(events.length, (k) => events[k] < x - EDGE_SHIFT_MS - EDGE_TOL_MS); i < events.length; i++) {
      const d = events[i] - x;
      if (d > EDGE_SHIFT_MS + EDGE_TOL_MS) break;
      if (open && d - EDGE_TOL_MS <= b) { b = d + EDGE_TOL_MS; continue; }
      if (open) mark(a, b);
      a = d - EDGE_TOL_MS;
      b = d + EDGE_TOL_MS;
      open = true;
    }
    if (open) mark(a, b);
  }
  for (let i = 1; i < SLOTS; i++) v[i] += v[i - 1];
  return v.subarray(0, SLOTS);
}

function rivalOf(v, at) {
  let top = 0;
  for (let i = 0; i < v.length; i++) if (Math.abs(i - at) > NEAR_SLOTS && v[i] > top) top = v[i];
  return top;
}

function peak(v) {
  if (!v.length) return null;
  let first = 0;
  for (let i = 1; i < v.length; i++) if (v[i] > v[first]) first = i;
  let last = first;
  while (last + 1 < v.length && v[last + 1] === v[first]) last++;
  const at = (first + last) >> 1;
  return { at, d: at * EDGE_STEP_MS - EDGE_SHIFT_MS, best: v[first] };
}

const slotOf = (d) => Math.max(0, Math.min(SLOTS - 1, Math.trunc((d + EDGE_SHIFT_MS) / EDGE_STEP_MS)));

function flat(cues, from = 0, to = cues.length) {
  const out = [];
  for (let i = from; i < to; i++) out.push(cues[i][0], cues[i][1]);
  return out;
}

function standout(events, edges, d) {
  const v = votes(events, edges);
  const at = slotOf(d);
  const w = EDGE_SAME_MS / EDGE_STEP_MS;
  let here = 0;
  for (let i = Math.max(0, at - w); i <= Math.min(SLOTS - 1, at + w); i++) here = Math.max(here, v[i]);
  return (here - rivalOf(v, at)) / Math.max(1, edges.length);
}

function refine(events, edges, d) {
  const lo = slotOf(d - EDGE_SAME_MS);
  const p = peak(votes(events, edges).subarray(lo, slotOf(d + EDGE_SAME_MS) + 1));
  return p ? p.d + lo * EDGE_STEP_MS : d;
}

function candidates(events, cues) {
  const out = [];
  const add = (edges, min, gain) => {
    if (edges.length < min) return null;
    const v = votes(events, edges);
    const p = peak(v);
    if ((p.best - rivalOf(v, p.at)) / edges.length >= gain && !out.some((c) => Math.abs(c - p.d) <= EDGE_SAME_MS)) out.push(p.d);
    return v;
  };
  const total = add(flat(cues), EDGE_MIN, EDGE_PEAK_GAIN);
  const end = cues.reduce((m, c) => Math.max(m, c[1]), 0);
  for (const [win, hop, min, gain] of WINDOWS) {
    for (let w = cues[0][0]; w < end; w += hop) {
      add(flat(cues, lower(cues.length, (k) => cues[k][0] < w), lower(cues.length, (k) => cues[k][0] < w + win)), min, gain);
    }
  }
  return { list: out, total };
}

function lightest(cost) {
  let m = 0;
  for (let i = 1; i < cost.length; i++) if (cost[i] < cost[m]) m = i;
  return m;
}

function path(hits, k) {
  let dp = hits[0].map((h) => 2 - h);
  const back = [];
  for (let i = 1; i < hits.length; i++) {
    const m = lightest(dp);
    const next = [], from = [];
    for (let j = 0; j < k; j++) {
      const stay = dp[j] <= dp[m] + SWITCH_COST;
      next.push((stay ? dp[j] : dp[m] + SWITCH_COST) + 2 - hits[i][j]);
      from.push(stay ? j : m);
    }
    dp = next;
    back.push(from);
  }
  let j = lightest(dp);
  const out = new Array(hits.length).fill(j);
  for (let i = hits.length - 1; i > 0; i--) { j = back[i - 1][j]; out[i - 1] = j; }
  return out;
}

function runs(choice) {
  const out = [];
  choice.forEach((k, i) => {
    const r = out[out.length - 1];
    if (r && r[2] === k) r[1] = i + 1; else out.push([i, i + 1, k]);
  });
  return out;
}

function switchTime(events, cues, from, to, before, after, floor) {
  const worth = (k, d) => [-1, 0, 2][near(events, cues[k][0] + d) + near(events, cues[k][1] + d)];
  const lo = Math.max(floor, cues[from][0] + before);
  const hi = Math.max(lo, cues[to - 1][0] + after);
  const marks = [];
  let score = 0;
  for (let k = from; k < to; k++) {
    marks.push([cues[k][1] + before, worth(k, before)], [cues[k][0] + after + 1, -worth(k, after)]);
    score += worth(k, after);
  }
  marks.sort((x, y) => x[0] - y[0]);
  let best = -Infinity, flats = [], i = 0;
  for (let t = lo; t <= hi; t += EDGE_STEP_MS) {
    while (i < marks.length && marks[i][0] <= t) score += marks[i++][1];
    if (score > best) { best = score; flats = [[t, t]]; continue; }
    if (score < best) continue;
    const f = flats[flats.length - 1];
    if (t - f[1] === EDGE_STEP_MS) f[1] = t; else flats.push([t, t]);
  }
  const close = Math.min(before, after), far = Math.max(before, after);
  const lost = (t) => {
    let n = 0;
    for (let k = from; k < to; k++) n += Math.max(0, Math.min(cues[k][1], t - close) - Math.max(cues[k][0], t - far));
    return n;
  };
  let least = Infinity, run = [lo, lo];
  for (const [x, y] of flats) {
    let open = null;
    for (let t = x; t <= y; t += SWITCH_STEP_MS) {
      const n = lost(t);
      if (n > least) { open = null; continue; }
      if (n < least) { least = n; run = [t, t]; open = t; continue; }
      if (open == null) open = t;
      if (t - open > run[1] - run[0]) run = [open, t];
    }
  }
  return Math.trunc((run[0] + run[1]) / 2);
}

function placeSwitches(events, cues, parts) {
  const at = [0];
  for (let n = 1; n < parts.length; n++) {
    const a = parts[n - 1], b = parts[n];
    const t = switchTime(events, cues, a[0], b[1], a[2], b[2], at[n - 1]);
    const first = Math.max(a[0] + 1, Math.min(b[1] - 1, lower(cues.length, (k) => cues[k][0] + b[2] < t)));
    a[1] = first;
    b[0] = first;
    at.push(t);
  }
  return at;
}

function fitEdges(events, target, ratio) {
  const cues = target.map(([a, b]) => [Math.round(a * ratio), Math.round(b * ratio)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const count = cues.length * 2;
  if (count < EDGE_MIN) return null;
  const { list: cands, total } = candidates(events, cues);
  if (!cands.length) return null;
  const chance = total.reduce((n, v) => n + v, 0) / total.length / count;
  const hits = cues.map(([a, b]) => cands.map((d) => near(events, a + d) + near(events, b + d)));
  const choice = path(hits, cands.length);
  const sum = (s, k) => { let n = 0; for (let i = s[0]; i < s[1]; i++) n += hits[i][k]; return n; };
  const rate = (s) => sum(s, s[2]) / (2 * (s[1] - s[0]));
  for (;;) {
    const segs = runs(choice);
    if (segs.length < 2) break;
    let weak = -1;
    segs.forEach((s, i) => {
      const edges = flat(cues, s[0], s[1]);
      const replays = i > 0 && cues[s[1] - 1][1] + cands[s[2]] <= cues[s[0] - 1][1] + cands[segs[i - 1][2]];
      if (!replays && s[1] - s[0] >= SEG_MIN_CUES && rate(s) >= chance + SEG_MIN_GAIN && standout(events, edges, cands[s[2]]) >= (edges.length < SHORT_SEG_EDGES ? SHORT_SEG_GAIN : EDGE_PEAK_GAIN)) return;
      if (weak < 0 || rate(s) < rate(segs[weak])) weak = i;
    });
    if (weak < 0) break;
    const s = segs[weak];
    const next = [segs[weak - 1], segs[weak + 1]].filter(Boolean).map((x) => x[2]);
    const k = next.length > 1 && sum(s, next[1]) >= sum(s, next[0]) ? next[1] : next[0];
    choice.fill(k, s[0], s[1]);
  }
  const parts = [];
  for (const [from, to, k] of runs(choice)) {
    const d = refine(events, flat(cues, from, to), cands[k]);
    const p = parts[parts.length - 1];
    if (p && Math.abs(p[2] - d) < SEG_MERGE_MS) { p[1] = to; p[2] = refine(events, flat(cues, p[0], to), p[2]); }
    else parts.push([from, to, d]);
  }
  const at = placeSwitches(events, cues, parts);
  let hit = 0;
  for (const [from, to, d] of parts) for (let i = from; i < to; i++) hit += near(events, cues[i][0] + d) + near(events, cues[i][1] + d);
  return { speed: ratio, hit: hit / count, chance, segments: parts.map((p, n) => [at[n], p[2]]) };
}

const breathe = () => new Promise((r) => setTimeout(r, 0));
const milli = (v) => Math.round(v * 1000) / 1000;

export async function judgeEdges(events, target) {
  const plain = fitEdges(events, target, 1);
  let other = null;
  for (const r of RATIOS) {
    await breathe();
    const f = fitEdges(events, target, r);
    if (f && (!other || f.hit >= other.hit)) other = f;
  }
  const f = plain && !(other && other.hit > plain.hit + RATIO_GAIN) ? plain : other;
  if (!f) return { sure: false };
  return {
    speed: f.speed,
    delay: f.segments[0][1] / 1000,
    segments: f.segments.map(([at, d]) => [at / 1000, d / 1000]),
    corr: milli(f.hit),
    margin: milli(f.hit - f.chance),
    sure: f.hit - f.chance >= EDGE_MIN_GAIN,
  };
}
