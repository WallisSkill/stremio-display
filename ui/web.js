import { t as tr, serverText } from "./i18n.js";
import { filmEdges, judgeEdges } from "./subsync.js";

const API = "https://api.strem.io/api/";
const CINEMETA = "https://v3-cinemeta.strem.io/manifest.json";
const COLLECTIONS = ["https://api.strem.io/addonsofficialcollection.json", "https://api.strem.io/addonscollection.json"];
const HLS_JS = "https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.13/hls.min.js";
const LOCAL_SERVER = "http://127.0.0.1:11470";
const SAVE_EVERY_MS = 30000;
const MAX_STEP_MS = 5000;

const store = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  },
  set(key, value) {
    try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  },
};

const listeners = new Map();
export function onWebEvent(name, fn) {
  if (!listeners.has(name)) listeners.set(name, []);
  listeners.get(name).push(fn);
}
function emit(name, payload) {
  for (const fn of listeners.get(name) || []) {
    try { fn({ payload }); } catch (e) {}
  }
}

async function api(method, body) {
  let res;
  try {
    res = await fetch(API + method, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw tr("web.connect", { who: "Stremio" });
  }
  const data = await res.json().catch(() => null);
  if (!data) throw tr("web.badReply", { who: "Stremio" });
  if (data.error) throw (data.error.message || tr("web.apiError"));
  return data.result;
}

const session = () => store.get("wistv.session");
const authKey = () => session()?.authKey || null;

const MAIN_PROFILE = "main";
const PROFILE_API = document.querySelector('meta[name="wistv-profile-api"]')?.content || "https://film.wis237.online/api/profile/";
const LINK_API = PROFILE_API.replace(/profile\/$/, "link/");

function activeProfile() {
  const saved = store.get("wistv.profile");
  const ok = saved && saved.user === session()?.user?._id && typeof saved.id === "string";
  return ok ? { id: saved.id, token: String(saved.token || "") } : { id: MAIN_PROFILE, token: "" };
}

const ROOM_API = document.querySelector('meta[name="wistv-room-api"]')?.content || "https://film.wis237.online/api/room/";
const CAST_API = ROOM_API.replace(/room\/$/, "cast/");

async function workerApi(base, who, method, body) {
  let res;
  try {
    res = await fetch(base + method, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw tr("web.connect", { who });
  }
  const data = await res.json().catch(() => null);
  if (!data) throw tr("web.badReply", { who });
  if (data.error) throw serverText(data.error) || tr("err.server");
  return data.result;
}

const profileApi = (method, body) => workerApi(PROFILE_API, tr("who.profiles"), method, body);

const datastore = (profile, method, body) =>
  profile.id === MAIN_PROFILE ? api(method, body) : profileApi(method, { ...body, profile: profile.id, token: profile.token });

function profileList(list) {
  if (!list.some((p) => p.id === activeProfile().id)) store.set("wistv.profile", null);
  return { active: activeProfile().id, list };
}

const CREDIT_WORDS = new Set(["sub", "subs", "subbed", "subber", "vietsub", "engsub", "fansub", "dịch", "fix", "fixed", "sync", "synced", "resync", "resynced", "rip", "ripped", "encoded", "edited", "corrected", "credit", "credits"]);
const CREDIT_PREFIXES = ["subtit", "translat", "vietsub", "fansub"];
const CREDIT_PHRASES = ["phụ đề", "biên dịch", "người dịch"];
const SUB_ADS = ["opensubtitles", "osdb.link", "vip member", "advertise"];

function subStamp(s) {
  const t = String(s || "").trim().split(/\s+/)[0].replace(",", ".");
  const [hms, frac = "0"] = t.split(".");
  let secs = 0;
  for (const part of hms.split(":")) { if (!/^\d+$/.test(part)) return null; secs = secs * 60 + Number(part); }
  if (!/^\d*$/.test(frac)) return null;
  return secs * 1000 + Number(frac.slice(0, 3).padEnd(3, "0"));
}

const stripBraces = (s) => s.replace(/\{[^}]*\}/g, "");
const stripTags = (s) => stripBraces(s.replace(/<[^>]*>/g, ""));

function isUrlToken(token) {
  const t = token.replace(/^[()[\]<>{}"',;:|]+|[()[\]<>{}"',;:|]+$/g, "").toLowerCase();
  if (t.includes("://") || t.startsWith("www.")) return true;
  const host = t.split("/")[0];
  const i = host.lastIndexOf(".");
  if (i <= 0) return false;
  const tld = host.slice(i + 1);
  return tld.length >= 2 && tld.length <= 6 && /^[a-z]+$/.test(tld);
}

function isCredit(text) {
  const low = stripTags(text).toLowerCase();
  if (SUB_ADS.some((a) => low.includes(a))) return false;
  if (CREDIT_PHRASES.some((p) => low.includes(p))) return true;
  return low.split(/\s+/).some((tok) => {
    if (!tok) return false;
    if (isUrlToken(tok)) return true;
    const w = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    return CREDIT_WORDS.has(w) || CREDIT_PREFIXES.some((p) => w.startsWith(p));
  });
}

function cleanCredit(text) {
  const lines = [];
  for (const line of stripTags(text).split("\n")) {
    const s = line.split(/\s+/).filter((t) => t && !isUrlToken(t)).join(" ").replaceAll("()", "").replaceAll("[]", "").replace(/^[\s\-|:·,]+|[\s\-|:·,]+$/g, "");
    if (/[\p{L}\p{N}]/u.test(s)) lines.push(s);
  }
  const joined = lines.join(" · ");
  return [...joined].length > 140 ? [...joined].slice(0, 139).join("") + "…" : joined;
}

function parseSubCues(raw) {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues = [];
  if (text.includes("[Events]") || /^Dialogue:/m.test(text)) {
    for (const line of text.split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const f = line.slice(9).split(",");
      if (f.length < 10) continue;
      const a = subStamp(f[1]), b = subStamp(f[2]);
      const body = stripBraces(f.slice(9).join(",")).replace(/\\[Nn]/g, "\n").trim();
      if (a != null && b != null && body) cues.push({ start: a, end: b, text: body });
    }
  } else {
    for (const block of text.split("\n\n")) {
      const lines = block.split("\n");
      const at = lines.findIndex((l) => l.includes("-->"));
      if (at < 0) continue;
      const [x, y] = lines[at].split("-->");
      const a = subStamp(x), b = subStamp(y);
      const body = lines.slice(at + 1).map((l) => l.trim()).filter(Boolean);
      if (a != null && b != null && body.length) cues.push({ start: a, end: b, text: body.join("\n") });
    }
  }
  return cues.sort((p, q) => p.start - q.start);
}

function summarizeSub(raw) {
  const cues = parseSubCues(raw);
  const n = cues.length;
  const credits = [];
  cues.forEach((c, i) => {
    if (i >= 3 && i + 3 < n) return;
    if (!isCredit(c.text)) return;
    const line = cleanCredit(c.text);
    if (line && !credits.includes(line)) credits.push(line);
  });
  return { credits, cues: n, start: n ? Math.min(...cues.map((c) => c.start)) : null, end: n ? Math.max(...cues.map((c) => c.end)) : null };
}

async function getJson(url) {
  let res;
  try { res = await fetch(url); } catch (e) { throw tr("web.addonConnect"); }
  if (!res.ok) throw `HTTP ${res.status}`;
  return res.json();
}

const addonBase = (a) => String(a.transportUrl || "").trim().replace(/\/manifest\.json$/, "").replace(/\/+$/, "");
const addonName = (a) => a.manifest?.name || addonBase(a);
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : null);

function supports(a, resource, kind, id) {
  const m = a.manifest || {};
  for (const r of m.resources || []) {
    const name = typeof r === "string" ? r : r?.name;
    if (name !== resource) continue;
    const types = (typeof r === "object" && strs(r.types)) || strs(m.types);
    const prefixes = (typeof r === "object" && strs(r.idPrefixes)) || strs(m.idPrefixes);
    const typeOk = !!types && types.includes(kind);
    const idOk = !prefixes || prefixes.some((p) => id.startsWith(p));
    if (typeOk && idOk) return true;
  }
  return false;
}

function resourceUrl(a, resource, kind, id, extra = []) {
  const ex = extra.length ? "/" + extra.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&") : "";
  return `${addonBase(a)}/${resource}/${encodeURIComponent(kind)}/${encodeURIComponent(id)}${ex}.json`;
}

let addonCache = null;
async function loadAddons(refresh = false) {
  if (addonCache && !refresh) return addonCache;
  const key = authKey();
  if (key) {
    const res = await api("addonCollectionGet", { type: "AddonCollectionGet", authKey: key, update: true });
    addonCache = res.addons || [];
  } else {
    addonCache = [{ transportUrl: CINEMETA, manifest: await getJson(CINEMETA), flags: { official: true, protected: true } }];
  }
  return addonCache;
}

async function rawCollection(key) {
  const res = await api("addonCollectionGet", { type: "AddonCollectionGet", authKey: key, update: true });
  return res.addons || [];
}

async function setCollection(key, list) {
  await api("addonCollectionSet", { type: "AddonCollectionSet", authKey: key, addons: list });
  return loadAddons(true);
}

const needKey = (msg) => { const k = authKey(); if (!k) throw msg; return k; };

let libraryCache = [];
const nowIso = () => new Date().toISOString();

function newItem(id, name, kind, poster, now) {
  return {
    _id: id, name, type: kind, poster, posterShape: "poster", removed: true, temp: true, _ctime: now, _mtime: now,
    state: { lastWatched: null, timeWatched: 0, timeOffset: 0, overallTimeWatched: 0, timesWatched: 0, flaggedWatched: 0, duration: 0, video_id: null, watched: null, noNotif: false },
    behaviorHints: { defaultVideoId: null, featuredVideoId: null, hasScheduledVideos: false },
  };
}

function cacheItem(item) {
  const i = libraryCache.findIndex((x) => x._id === item._id);
  if (i >= 0) libraryCache[i] = item; else libraryCache.push(item);
}

async function libraryPut(key, item, profile = activeProfile()) {
  await datastore(profile, "datastorePut", { authKey: key, collection: "libraryItem", changes: [item] });
  if (profile.id === activeProfile().id) cacheItem(item);
}

let relay = { base: null, at: 0 };
async function serverBase(force = false) {
  const manual = store.get("wistv.server");
  if (manual) return manual.replace(/\/+$/, "");
  if (!force && Date.now() - relay.at < 60000) return relay.base;
  const key = authKey();
  relay = { base: null, at: Date.now() };
  if (!key) return null;
  try {
    const api = document.querySelector('meta[name="wistv-relay-api"]')?.content || "api/relay";
    const res = await fetch(api, { headers: { "x-auth-key": key }, cache: "no-store" });
    if (res.ok) {
      const j = await res.json();
      if (j.url && j.token) relay.base = `${j.url}/${j.token}`;
    }
  } catch (e) {}
  return relay.base;
}

async function serverAlive(base) {
  if (!base) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(`${base}/settings`, { signal: ctl.signal, cache: "no-store" });
    clearTimeout(t);
    return res.ok;
  } catch (e) { return false; }
}

async function torrentMedia(base, stream) {
  const hash = String(stream.infoHash).toLowerCase();
  const sources = Array.isArray(stream.sources) && stream.sources.length ? stream.sources : [`dht:${hash}`];
  const body = { torrent: { infoHash: hash }, peerSearch: { sources, min: 40, max: 150 } };
  if (stream.fileIdx == null) body.guessFileIdx = {};
  let created;
  try {
    const res = await fetch(`${base}/${hash}/create`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    created = await res.json();
  } catch (e) { throw tr("web.torrentPc"); }
  let idx = stream.fileIdx ?? created?.guessedFileIdx;
  if (idx == null && Array.isArray(created?.files)) {
    let best = -1;
    created.files.forEach((f, i) => { if (best < 0 || (f.length || 0) > (created.files[best].length || 0)) best = i; });
    idx = best >= 0 ? best : null;
  }
  if (idx == null) throw tr("err.torrentNoVideo");
  return `${LOCAL_SERVER}/${hash}/${idx}`;
}

let hlsLoading = null;
function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsLoading) {
    hlsLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = HLS_JS;
      s.crossOrigin = "anonymous";
      s.onload = () => resolve(window.Hls);
      s.onerror = () => { hlsLoading = null; reject(tr("web.hlsLib")); };
      document.head.append(s);
    });
  }
  return hlsLoading;
}

function parseTime(s) {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/.exec(s || "");
  if (!m) return NaN;
  const frac = Number(m[4]) / 10 ** m[4].length;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + frac;
}

const cleanText = (t) => t.replace(/\\N/gi, "\n").replace(/\{[^}]*\}/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

function parseSubs(raw) {
  const text = raw.replace(/^﻿/, "").replace(/\r/g, "");
  const cues = [];
  if (/^\[Script Info\]/im.test(text)) {
    for (const line of text.split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const parts = line.slice(9).split(",");
      if (parts.length < 10) continue;
      const body = cleanText(parts.slice(9).join(","));
      if (body) cues.push({ start: parseTime(parts[1]), end: parseTime(parts[2]), text: body });
    }
  } else {
    for (const block of text.split(/\n{2,}/)) {
      const lines = block.split("\n");
      const i = lines.findIndex((l) => l.includes("-->"));
      if (i < 0) continue;
      const [a, b] = lines[i].split("-->");
      const body = cleanText(lines.slice(i + 1).join("\n"));
      if (body) cues.push({ start: parseTime(a), end: parseTime(b), text: body });
    }
  }
  return cues.filter((c) => !isNaN(c.start) && !isNaN(c.end)).sort((x, y) => x.start - y.start);
}

const SUB_STYLE = { scale: 1, pos: 100, margin: 60, color: "#FFFFFF", font: "Segoe UI Semibold", bold: false, italic: false, outline: 2.4, shadow: 1, box: false };

function mpvColor(v) {
  const m = /^#([0-9a-f]{2})?([0-9a-f]{6})$/i.exec(v || "");
  if (!m) return "#ffffff";
  const alpha = m[1] ? parseInt(m[1], 16) / 255 : 1;
  const rgb = m[2];
  return `rgba(${parseInt(rgb.slice(0, 2), 16)},${parseInt(rgb.slice(2, 4), 16)},${parseInt(rgb.slice(4, 6), 16)},${alpha.toFixed(3)})`;
}

const TIMINGS_KEEP = 20;
const subTimes = new Map();
let film = { url: null, edges: null };

function filmReference() {
  const url = P.source;
  if (P.finished || !url) return Promise.resolve([]);
  if (film.url !== url) film = { url, edges: filmEdges(url).catch(() => []) };
  return film.edges;
}

function subTimings(url) {
  const old = subTimes.get(url);
  if (old) return old;
  const job = subText(url).then((text) => parseSubs(text).map((c) => [Math.round(c.start * 1000), Math.round(c.end * 1000)]).filter(([a, b]) => b > a));
  subTimes.set(url, job);
  job.catch(() => subTimes.delete(url));
  for (const k of [...subTimes.keys()].slice(0, -TIMINGS_KEEP)) subTimes.delete(k);
  return job;
}

async function syncOne(tracks, url) {
  try {
    const cues = await subTimings(url);
    let best = { sure: false };
    for (const t of tracks) {
      const r = await judgeEdges(t, cues);
      if (best.corr == null || (r.corr ?? -1) >= best.corr) best = r;
    }
    return { ...best, url };
  } catch (e) {
    return { url, error: String(e?.message || e) };
  }
}

const P = {
  root: null, video: null, subsEl: null, hls: null, ctx: null, session: 0, base: null, hlsId: null,
  loaded: false, buffering: true, ended: false, finished: true, timer: null, raf: 0,
  ext: [], sid: null, subDelay: 0, subSpeed: 1, fit: "", style: { ...SUB_STYLE }, sig: "", watch: null, saving: Promise.resolve(),
};

function layoutVideo() {
  const v = P.video;
  if (!v) return;
  if (!window.__wistvLg) { v.style.objectFit = P.fit; return; }
  const W = window.innerWidth;
  const H = window.innerHeight;
  const ratio = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : W / H;
  const cover = P.fit === "cover" || P.fit === "fill";
  const w = cover ? Math.round(Math.max(W, H * ratio)) : W;
  const h = cover ? Math.round(Math.max(H, W / ratio)) : H;
  Object.assign(v.style, { position: "absolute", maxWidth: "none", objectFit: "contain", width: `${w}px`, height: `${h}px`, left: `${Math.round((W - w) / 2)}px`, top: `${Math.round((H - h) / 2)}px` });
}

function ensureDom() {
  if (P.root) return;
  P.video = document.createElement("video");
  P.video.setAttribute("playsinline", "");
  P.video.setAttribute("webkit-playsinline", "");
  P.video.setAttribute("autopictureinpicture", "");
  P.video.preload = "auto";
  layoutVideo();
  P.subsEl = document.createElement("div");
  P.subsEl.id = "wv-subs";
  P.root = document.createElement("div");
  P.root.id = "wv";
  P.root.append(P.video, P.subsEl);
  document.body.prepend(P.root);
  const v = P.video;
  watchVideoFs(v);
  v.addEventListener("loadedmetadata", () => {
    if (P.finished) return;
    P.loaded = true;
    layoutVideo();
    if (P.ctx.start > 0 && v.currentTime < 1) v.currentTime = P.ctx.start / 1000;
  });
  v.addEventListener("waiting", () => { P.buffering = true; });
  v.addEventListener("playing", () => { P.buffering = false; });
  v.addEventListener("canplay", () => { P.buffering = false; });
  v.addEventListener("seeking", () => { P.buffering = true; });
  v.addEventListener("seeked", () => { P.buffering = false; });
  v.addEventListener("ended", () => finish({ ended: true }));
  v.addEventListener("error", () => {
    if (P.finished || !v.error) return;
    if (useFallback()) return;
    finish({ error: P.base ? tr("web.cantPlay") : tr("web.format") });
  });
  v.addEventListener("resize", layoutVideo);
  window.addEventListener("resize", () => { paintStyle(); layoutVideo(); });
}

function bufferedEnd() {
  const v = P.video;
  for (let i = 0; i < v.buffered.length; i++) {
    if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) return v.buffered.end(i);
  }
  return v.currentTime;
}

const nativeAudio = () => (!P.hls && P.video?.audioTracks?.length > 1 ? [...P.video.audioTracks] : []);
const nativeAudioAt = () => nativeAudio().findIndex((t) => t.enabled);

function trackList() {
  const out = [];
  nativeAudio().forEach((t, i) => out.push({ id: i + 1, type: "audio", title: t.label || "", lang: t.language || "", codec: null, channels: null, external: false, selected: !!t.enabled }));
  if (P.hls) {
    P.hls.audioTracks.forEach((t, i) => out.push({ id: i + 1, type: "audio", title: t.name, lang: t.lang, codec: null, channels: t.channels || null, external: false, selected: P.hls.audioTrack === i }));
  }
  P.ext.forEach((s, i) => out.push({ id: i + 1, type: "sub", title: s.title, lang: s.lang, codec: null, channels: null, external: true, file: s.url || null, selected: P.sid === i + 1 }));
  return out;
}

function snapshot() {
  const v = P.video;
  const s = {
    session: P.session,
    loaded: P.loaded,
    time: v.currentTime || 0,
    duration: isFinite(v.duration) ? v.duration : 0,
    paused: v.paused,
    buffering: !P.loaded || v.seeking || (P.buffering && v.readyState < 3),
    cache: P.loaded ? bufferedEnd() : null,
    cachePercent: null,
    volume: Math.round(v.volume * 100),
    mute: v.muted,
    speed: v.playbackRate,
    sid: P.sid ? String(P.sid) : "no",
    aid: P.hls ? String(P.hls.audioTrack + 1) : String(Math.max(0, nativeAudioAt()) + 1),
    subDelay: P.subDelay,
  };
  const sig = `${P.ext.length}|${P.sid}|${P.hls ? P.hls.audioTracks.length + ":" + P.hls.audioTrack : nativeAudio().length + ":" + nativeAudioAt()}`;
  if (sig !== P.sig) { P.sig = sig; s.tracks = trackList(); }
  return s;
}

function tick() {
  if (P.finished) return;
  const s = snapshot();
  emit("player-state", s);
  if (!s.loaded) return;
  const pos = Math.round(s.time * 1000);
  const dur = Math.round(s.duration * 1000);
  const w = P.watch;
  if (w.lastPos != null && !s.paused && !s.buffering && pos > w.lastPos && pos - w.lastPos < MAX_STEP_MS) w.unsaved += pos - w.lastPos;
  w.lastPos = pos;
  const justPaused = s.paused && !w.wasPaused;
  w.wasPaused = s.paused;
  if (dur > 0 && w.unsaved > 0 && (justPaused || Date.now() - w.lastSave >= SAVE_EVERY_MS)) {
    w.lastSave = Date.now();
    const watched = w.unsaved;
    w.unsaved = 0;
    queueSave(P.ctx, { position: pos, duration: dur, watched, finished: false }, true);
  }
}

function currentCueText() {
  const list = P.sid ? P.ext[P.sid - 1]?.cues : null;
  if (!list || !list.length) return "";
  const t = (P.video.currentTime - P.subDelay) / P.subSpeed;
  let lo = 0, hi = list.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].start <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const out = [];
  for (let i = idx; i >= 0 && i > idx - 8; i--) if (list[i].end > t) out.unshift(list[i].text);
  return out.join("\n");
}

let lastSubText = null;
function drawSubs() {
  const text = P.finished ? "" : currentCueText();
  if (text !== lastSubText) {
    lastSubText = text;
    P.subsEl.replaceChildren(...(text ? text.split("\n").map((line) => { const span = document.createElement("span"); span.textContent = line; return span; }) : []));
  }
  P.raf = requestAnimationFrame(drawSubs);
}

function paintStyle() {
  if (!P.subsEl) return;
  const st = P.style;
  const u = (window.innerHeight || 720) / 720;
  const e = P.subsEl.style;
  e.fontSize = `${44 * st.scale * u}px`;
  e.bottom = `calc(${100 - Math.min(100, st.pos)}% + ${st.margin * u}px)`;
  e.color = mpvColor(st.color);
  e.fontFamily = `'${st.font}', 'Segoe UI', system-ui, sans-serif`;
  e.fontWeight = st.bold ? "800" : st.font.includes("Semibold") ? "600" : "400";
  e.fontStyle = st.italic ? "italic" : "normal";
  e.setProperty("--stroke", `${st.box ? 0 : st.outline * u * 2}px`);
  e.textShadow = st.shadow > 0 ? `${st.shadow * u}px ${st.shadow * u}px ${st.shadow * u}px rgba(0,0,0,0.85)` : "none";
  P.subsEl.classList.toggle("box", !!st.box);
}

function setStyleProp(name, value) {
  const st = P.style;
  const num = Number(value);
  switch (name) {
    case "sub-scale": st.scale = num || 1; break;
    case "sub-pos": st.pos = isNaN(num) ? 100 : num; break;
    case "sub-margin-y": st.margin = isNaN(num) ? 60 : num; break;
    case "sub-color": st.color = value; break;
    case "sub-font": st.font = value; break;
    case "sub-bold": st.bold = value === "yes"; break;
    case "sub-italic": st.italic = value === "yes"; break;
    case "sub-outline-size": case "sub-border-size": st.outline = isNaN(num) ? 2.4 : num; break;
    case "sub-shadow-offset": st.shadow = isNaN(num) ? 1 : num; break;
    case "sub-border-style": st.box = value === "background-box" || value === "opaque-box"; break;
    default: return false;
  }
  paintStyle();
  return true;
}

async function subText(url) {
  const via = P.base ? `${P.base}/subtitles.vtt?from=${encodeURIComponent(url)}` : url;
  try { const res = await fetch(via); if (!res.ok) throw 0; return await res.text(); }
  catch (e) {
    if (via === url) throw tr("web.subLoad");
    try { return await (await fetch(url)).text(); } catch (x) { throw tr("web.subLoad"); }
  }
}

async function addSubtitle(url, title, lang) {
  const text = await subText(url);
  const cues = parseSubs(text);
  if (!cues.length) throw tr("web.subEmpty");
  P.ext.push({ title, lang, cues, url });
  P.sid = P.ext.length;
}

function destroyMedia() {
  cancelAnimationFrame(P.raf);
  clearInterval(P.timer);
  if (P.hls) { try { P.hls.destroy(); } catch (e) {} P.hls = null; }
  thumbClose();
  P.thumbSrc = null;
  const v = P.video;
  if (v) { v.pause(); v.removeAttribute("src"); try { v.load(); } catch (e) {} }
  if (P.base && P.hlsId) fetch(`${P.base}/hlsv2/${P.hlsId}/destroy`).catch(() => {});
  P.hlsId = null;
  lastSubText = null;
  if (P.subsEl) P.subsEl.replaceChildren();
  document.body.classList.remove("web-playing");
}

function finish({ ended = false, error = null } = {}) {
  if (P.finished) return;
  P.finished = true;
  const v = P.video;
  const duration = isFinite(v.duration) ? Math.round(v.duration * 1000) : 0;
  const position = ended ? duration : Math.round((v.currentTime || 0) * 1000);
  const ctx = P.ctx;
  const w = P.watch;
  if (w.lastPos != null && position > w.lastPos && position - w.lastPos < MAX_STEP_MS) w.unsaved += position - w.lastPos;
  destroyMedia();
  emit("player-ended", { session: ctx.session, id: ctx.id, video: ctx.video, position, duration, ended, error });
  if (!error) {
    const finishedWatching = ended || (duration > 0 && position * 10 >= duration * 9);
    queueSave(ctx, { position, duration, watched: w.unsaved, finished: finishedWatching }, false);
  }
}

function queueSave(ctx, p, quiet) {
  P.saving = P.saving.then(() => saveProgress(ctx, p)).then(
    () => emit("library-changed", { ok: true, quiet }),
    (e) => { if (!quiet) emit("library-changed", { ok: false, error: String(e) }); },
  );
}

async function saveProgress(ctx, p) {
  const key = authKey();
  if (!key || String(ctx.id).startsWith("local:") || ctx.kind === "tv" || !p.duration) return;
  const now = nowIso();
  const profile = ctx.profile || { id: MAIN_PROFILE, token: "" };
  const found = await datastore(profile, "datastoreGet", { authKey: key, collection: "libraryItem", ids: [ctx.id], all: false });
  const item = (Array.isArray(found) && found.find((i) => i._id === ctx.id)) || newItem(ctx.id, ctx.name, ctx.kind, ctx.poster, now);
  if (!item.state || typeof item.state !== "object") item.state = {};
  const s = item.state;
  const n = (v) => (typeof v === "number" ? v : 0);
  const same = s.video_id === ctx.video;
  s.lastWatched = now;
  s.video_id = ctx.video;
  s.duration = p.duration;
  s.timeWatched = (same ? n(s.timeWatched) : 0) + p.watched;
  s.overallTimeWatched = n(s.overallTimeWatched) + p.watched;
  if (ctx.kind === "series") {
    const m = /:(\d+):(\d+)$/.exec(ctx.video || "");
    if (m) { s.season = Number(m[1]); s.episode = Number(m[2]); }
  }
  if (!same) s.flaggedWatched = 0;
  if (p.finished) {
    s.timeOffset = 0;
    s.timesWatched = n(s.timesWatched) + 1;
    s.flaggedWatched = 1;
  } else {
    s.timeOffset = p.position;
    if (s.timesWatched == null) s.timesWatched = 0;
    if (s.flaggedWatched == null) s.flaggedWatched = 0;
  }
  if (s.noNotif == null) s.noNotif = false;
  item._mtime = now;
  await libraryPut(key, item, profile);
}

function useFallback() {
  const src = P.fallback;
  if (!src) return false;
  P.fallback = null;
  if (P.hls) { try { P.hls.destroy(); } catch (e) {} P.hls = null; }
  thumbClose();
  P.thumbSrc = null;
  if (P.base && P.hlsId) fetch(`${P.base}/hlsv2/${P.hlsId}/destroy`).catch(() => {});
  P.hlsId = null;
  P.loaded = false;
  P.buffering = true;
  attach(src, /\.m3u8(\?|$)/i.test(src))
    .then(() => {
      if (P.ctx.start > 0) P.video.addEventListener("loadedmetadata", () => { P.video.currentTime = P.ctx.start / 1000; }, { once: true });
      return P.video.play();
    })
    .catch((e) => { if (!P.finished) finish({ error: typeof e === "string" ? e : tr("web.cantPlay") }); });
  return true;
}

async function thumbOnce(at) {
  const t = P.thumbSrc;
  if (!t || P.finished || !Number.isFinite(at)) throw tr("web.cantPlay");
  if (!P.thumb || P.thumb.src !== t.src) {
    thumbClose();
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    let hls = null;
    if (t.isHls && window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ maxBufferLength: 1, maxMaxBufferLength: 2, startPosition: at, autoStartLoad: true });
      hls.loadSource(t.src);
      hls.attachMedia(v);
    } else {
      v.src = t.src;
    }
    P.thumb = { src: t.src, v, hls, timer: 0 };
  }
  const th = P.thumb;
  clearTimeout(th.timer);
  th.timer = setTimeout(thumbClose, 30000);
  const v = th.v;
  const once = (name) => new Promise((resolve, reject) => {
    const done = () => { clearTimeout(timer); v.removeEventListener("error", fail); resolve(); };
    const fail = () => { clearTimeout(timer); v.removeEventListener(name, done); reject(tr("web.cantPlay")); };
    const timer = setTimeout(() => { v.removeEventListener(name, done); v.removeEventListener("error", fail); reject(tr("web.cantPlay")); }, 8000);
    v.addEventListener(name, done, { once: true });
    v.addEventListener("error", fail, { once: true });
  });
  if (v.readyState < 1) await once("loadedmetadata");
  const seeked = once("seeked");
  v.currentTime = Math.min(at, Math.max(0, (v.duration || at) - 0.5));
  await seeked;
  if (v.readyState < 2) await once("loadeddata");
  const w = 320;
  const h = Math.max(1, Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16)));
  const bitmap = await createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" });
  return { bitmap, w, h };
}

function thumbClose() {
  const th = P.thumb;
  P.thumb = null;
  if (!th) return;
  clearTimeout(th.timer);
  if (th.hls) { try { th.hls.destroy(); } catch (e) {} }
  try { th.v.removeAttribute("src"); th.v.load(); } catch (e) {}
}

async function attach(src, isHls) {
  P.thumbSrc = P.base && String(src).startsWith(P.base) ? null : { src, isHls };
  const v = P.video;
  if (isHls) {
    let Hls = null;
    try { Hls = await loadHls(); } catch (e) { Hls = null; }
    if (Hls && Hls.isSupported()) {
      const patient = {
        default: {
          maxTimeToFirstByteMs: 90000,
          maxLoadTimeMs: 180000,
          timeoutRetry: { maxNumRetry: 3, retryDelayMs: 0, maxRetryDelayMs: 0 },
          errorRetry: { maxNumRetry: 6, retryDelayMs: 1000, maxRetryDelayMs: 8000 },
        },
      };
      const quick = { default: { ...patient.default, errorRetry: { maxNumRetry: 2, retryDelayMs: 1000, maxRetryDelayMs: 4000 } } };
      P.hls = new Hls({
        maxBufferLength: 60,
        startPosition: P.ctx.start > 0 ? P.ctx.start / 1000 : -1,
        manifestLoadPolicy: quick,
        playlistLoadPolicy: quick,
        fragLoadPolicy: patient,
      });
      P.hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal || P.finished) return;
        if (!useFallback()) finish({ error: tr("web.hlsError") });
      });
      P.hls.loadSource(src);
      P.hls.attachMedia(v);
      return;
    }
    if (!v.canPlayType("application/vnd.apple.mpegurl")) throw tr("web.noHls");
  }
  v.src = src;
}

async function play({ stream, ctx }) {
  if (stream.externalUrl && !stream.url && !stream.infoHash) {
    window.open(stream.externalUrl, "_blank", "noopener");
    return;
  }
  if (stream.ytId) {
    window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(stream.ytId)}`, "_blank", "noopener");
    return;
  }
  ensureDom();
  if (!P.finished) { P.finished = true; destroyMedia(); }
  P.ctx = { ...ctx, profile: activeProfile() };
  P.session = ctx.session;
  P.loaded = false;
  P.buffering = true;
  P.ext = [];
  P.sid = null;
  P.source = null;
  P.subDelay = 0;
  P.subSpeed = 1;
  P.sig = "";
  P.watch = { lastPos: null, unsaved: 0, lastSave: Date.now(), wasPaused: false };
  P.finished = false;
  document.body.classList.add("web-playing");
  const base = await serverBase();
  P.base = base && (await serverAlive(base)) ? base : null;
  if (!P.base && base) relay.at = 0;
  if (P.finished || P.session !== ctx.session) return;
  let media;
  if (stream.infoHash) {
    if (!P.base) { P.finished = true; destroyMedia(); throw tr("web.torrentNeedsPc"); }
    media = await torrentMedia(P.base, stream);
  } else if (stream.url) {
    media = stream.url;
  } else {
    P.finished = true;
    destroyMedia();
    throw tr("err.sourceType");
  }
  if (P.finished || P.session !== ctx.session) return;
  P.source = !stream.infoHash && /^https?:/i.test(media) && !/\.(m3u8|mp4)(\?|$)/i.test(media) ? media : null;
  P.fallback = P.base && !stream.infoHash && /^https?:/i.test(media) ? media : null;
  try {
    if (P.base) {
      P.hlsId = `wistv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const q = `mediaURL=${encodeURIComponent(media)}&videoCodecs=h264&audioCodecs=aac&audioCodecs=mp3&maxAudioChannels=2&maxWidth=1920`;
      await attach(`${P.base}/hlsv2/${P.hlsId}/master.m3u8?${q}`, true);
    } else {
      await attach(media, /\.m3u8(\?|$)/i.test(media));
    }
  } catch (e) {
    P.finished = true;
    destroyMedia();
    throw e;
  }
  paintStyle();
  P.timer = setInterval(tick, 250);
  P.raf = requestAnimationFrame(drawSubs);
  P.video.play().catch(() => {});
}

function command({ args }) {
  if (P.finished) throw tr("err.playerIdle");
  const v = P.video;
  const [c, a, b] = args;
  if (c === "cycle" && a === "pause") { if (v.paused) v.play().catch(() => {}); else v.pause(); return; }
  if (c === "cycle" && a === "mute") { v.muted = !v.muted; return; }
  if (c === "set" && a === "mute") { v.muted = b === "yes"; return; }
  if (c === "set" && a === "pause") { if (b === "yes") v.pause(); else v.play().catch(() => {}); return; }
  if (c === "seek") {
    const n = Number(a);
    const dur = isFinite(v.duration) ? v.duration : Infinity;
    v.currentTime = Math.max(0, Math.min(dur - 0.5, b === "absolute" ? n : v.currentTime + n));
    return;
  }
  if (c === "add" && a === "sub-delay") { P.subDelay = Math.round((P.subDelay + Number(b)) * 10) / 10; return; }
  if (c === "sub-add") return addSubtitle(a, args[3] || tr("set.subs"), args[4] || "");
  if (c === "quit") { finish({}); return; }
  throw tr("web.badCommand", { c });
}

function setProp({ name, value }) {
  if (setStyleProp(name, value)) return;
  if (P.finished) throw tr("err.playerIdle");
  const v = P.video;
  if (name === "volume") { v.volume = Math.max(0, Math.min(1, Number(value) / 100)); if (v.volume > 0) v.muted = false; return; }
  if (name === "speed") { v.playbackRate = Number(value) || 1; return; }
  if (name === "sub-delay") { P.subDelay = Math.round((Number(value) || 0) * 1000) / 1000; return; }
  if (name === "sub-speed") { const r = Number(value); P.subSpeed = r > 0 ? r : 1; return; }
  if (name === "sid") { const n = Number(value); P.sid = n > 0 && n <= P.ext.length ? n : null; return; }
  if (name === "aid") {
    const at = Math.max(0, Number(value) - 1);
    if (P.hls) P.hls.audioTrack = at;
    else nativeAudio().forEach((t, i) => { t.enabled = i === at; });
    return;
  }
  if (name === "sub-back-color" || name === "sub-outline-color" || name === "sub-border-color") return;
  throw tr("web.unsupportedProp", { name });
}

const pageFs = () => document.fullscreenElement || document.webkitFullscreenElement || null;
let videoFs = false;

function pageFsRequest() {
  const el = document.documentElement;
  if (el.requestFullscreen) return () => el.requestFullscreen({ navigationUI: "hide" });
  if (el.webkitRequestFullscreen) return () => el.webkitRequestFullscreen();
  return null;
}

function fullscreenChanged() {
  if (!pageFs()) { try { screen.orientation.unlock(); } catch (e) {} }
  emit("player-fullscreen", { on: !!pageFs() || videoFs });
}
document.addEventListener("fullscreenchange", fullscreenChanged);
document.addEventListener("webkitfullscreenchange", fullscreenChanged);

function nativeSubs(show) {
  const v = P.video;
  if (!v || !v.addTextTrack || typeof VTTCue === "undefined") return;
  if (!P.track) P.track = v.addTextTrack("subtitles", tr("set.subs"), "vi");
  const t = P.track;
  for (const c of [...(t.cues || [])]) t.removeCue(c);
  const list = show && P.sid ? P.ext[P.sid - 1]?.cues : null;
  if (list) for (const c of list) {
    const start = c.start * P.subSpeed + P.subDelay;
    const end = c.end * P.subSpeed + P.subDelay;
    if (end > 0) t.addCue(new VTTCue(Math.max(0, start), end, c.text));
  }
  t.mode = list && list.length ? "showing" : "disabled";
}

function watchVideoFs(v) {
  v.addEventListener("webkitbeginfullscreen", () => { videoFs = true; nativeSubs(true); fullscreenChanged(); });
  v.addEventListener("webkitendfullscreen", () => { videoFs = false; nativeSubs(false); fullscreenChanged(); });
}

async function fullscreen({ on }) {
  const cur = !!pageFs() || videoFs;
  const next = on == null ? !cur : !!on;
  if (next === cur) return cur;
  if (next) {
    const req = pageFsRequest();
    if (req) {
      try { await Promise.race([req(), new Promise((r) => setTimeout(r, 1500))]); } catch (e) {}
      if (pageFs()) { try { await screen.orientation.lock("landscape"); } catch (e) {} }
      return !!pageFs();
    }
    const v = P.video;
    if (!v || !v.webkitEnterFullscreen) throw tr("web.noFs");
    if (P.finished || v.readyState < 1) throw tr("web.fsWait");
    nativeSubs(true);
    try { v.webkitEnterFullscreen(); } catch (e) { nativeSubs(false); throw tr("web.fsFail"); }
    return true;
  }
  if (videoFs) {
    try { P.video.webkitExitFullscreen(); } catch (e) {}
    return false;
  }
  try { screen.orientation.unlock(); } catch (e) {}
  try { await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()); } catch (e) {}
  return !!pageFs();
}

export const web = {
  async session() { return session()?.user || null; },
  async login({ email, password }) {
    const res = await api("login", { type: "Login", email: String(email || "").trim(), password, facebook: false });
    if (!res?.authKey) throw tr("err.loginFailed");
    const u = res.user || {};
    const user = { _id: u._id, email: u.email, fullname: u.fullname, avatar: u.avatar };
    store.set("wistv.session", { authKey: res.authKey, user });
    store.set("wistv.profile", null);
    libraryCache = [];
    addonCache = null;
    relay = { base: null, at: 0 };
    return user;
  },
  async login_key({ authKey: key }) {
    const u = await api("getUser", { type: "GetUser", authKey: key });
    if (!u?._id) throw tr("err.loginFailed");
    const user = { _id: u._id, email: u.email, fullname: u.fullname, avatar: u.avatar };
    store.set("wistv.session", { authKey: key, user });
    store.set("wistv.profile", null);
    libraryCache = [];
    addonCache = null;
    relay = { base: null, at: 0 };
    return user;
  },
  async logout() {
    const key = authKey();
    store.set("wistv.session", null);
    store.set("wistv.profile", null);
    addonCache = null;
    libraryCache = [];
    relay = { base: null, at: 0 };
    if (key) await api("logout", { type: "Logout", authKey: key }).catch(() => {});
  },
  async addons({ refresh } = {}) { return loadAddons(!!refresh); },
  async catalog({ url, kind, id, extra }) {
    const r = await getJson(resourceUrl({ transportUrl: url }, "catalog", kind, id, extra || []));
    return r.metas || [];
  },
  async meta({ kind, id }) {
    let lastErr = null;
    for (const a of (await loadAddons()).filter((x) => supports(x, "meta", kind, id))) {
      try { const r = await getJson(resourceUrl(a, "meta", kind, id)); if (r && r.meta) return r.meta; } catch (e) { lastErr = e; }
    }
    throw lastErr || tr("err.noMeta");
  },
  async stream_addons({ kind, id }) {
    return (await loadAddons()).filter((a) => supports(a, "stream", kind, id)).map((a) => ({ url: a.transportUrl, addon: addonName(a), logo: a.manifest?.logo }));
  },
  async streams_from({ url, kind, id }) {
    const a = (await loadAddons()).find((x) => x.transportUrl === url && supports(x, "stream", kind, id));
    if (!a) throw tr("err.addonGone");
    const v = await getJson(resourceUrl(a, "stream", kind, id));
    return { addon: addonName(a), logo: a.manifest?.logo, streams: Array.isArray(v?.streams) ? v.streams : [] };
  },
  async subtitles({ kind, id }) {
    const list = (await loadAddons()).filter((a) => supports(a, "subtitles", kind, id));
    const results = await Promise.all(list.map((a) => getJson(resourceUrl(a, "subtitles", kind, id)).then((v) => [a, v], () => [a, null])));
    const out = [];
    for (const [a, v] of results) for (const s of v?.subtitles || []) if (s.url) out.push({ ...s, addon: addonName(a) });
    return out;
  },
  async subtitle_listen() {},
  async subtitle_sync({ urls }) {
    const tracks = await filmReference();
    const state = { indexed: tracks.length > 0, heard: 0, need: 0, cues: tracks[0]?.length || 0, listening: false };
    const results = [];
    if (tracks.length) for (const url of urls) results.push(await syncOne(tracks, url));
    return { state, results };
  },
  async subtitle_info({ url }) {
    if (!/^https?:\/\//.test(url)) throw tr("err.badSubUrl");
    const r = await fetch(url);
    if (!r.ok) throw `HTTP ${r.status}`;
    const text = await r.text();
    if (text.length > 4 << 20) throw tr("err.subTooBig");
    return summarizeSub(text);
  },
  async library() {
    const key = authKey();
    if (!key) return [];
    const res = await datastore(activeProfile(), "datastoreGet", { authKey: key, collection: "libraryItem", ids: [], all: true });
    libraryCache = Array.isArray(res) ? res : [];
    return libraryCache;
  },
  async profiles() {
    const key = authKey();
    if (!key) return { active: MAIN_PROFILE, list: [] };
    const list = await profileApi("profilesGet", { authKey: key });
    return profileList(Array.isArray(list) ? list : []);
  },
  async profiles_save({ list, tokens }) {
    const key = needKey(tr("err.loginProfiles"));
    const saved = await profileApi("profilesSet", { authKey: key, profiles: list, tokens: tokens || {} });
    return profileList(Array.isArray(saved) ? saved : []);
  },
  async room_create() {
    const key = needKey(tr("room.needLogin"));
    return workerApi(ROOM_API, tr("who.rooms"), "create", { authKey: key });
  },
  async intro_times() {
    return null;
  },
  async link_approve({ code }) {
    const key = needKey(tr("link.needLogin"));
    return workerApi(LINK_API, tr("who.rooms"), `${encodeURIComponent(code)}/approve`, { authKey: key });
  },
  async cast_token() {
    const key = needKey(tr("room.needLogin"));
    return workerApi(CAST_API, tr("who.rooms"), "token", { authKey: key });
  },
  async prefs_get() {
    const key = authKey();
    if (!key) return null;
    const p = activeProfile();
    return profileApi("prefsGet", { authKey: key, profile: p.id, token: p.token });
  },
  async prefs_set({ prefs, profile }) {
    const key = authKey();
    if (!key) return;
    const p = activeProfile();
    if (profile && profile !== p.id) throw tr("err.profileChanged");
    await profileApi("prefsSet", { authKey: key, profile: p.id, token: p.token, prefs });
  },
  async profile_unlock({ id, pin }) {
    const key = needKey(tr("err.loginProfiles"));
    const res = await profileApi("profileUnlock", { authKey: key, profile: id, pin });
    return String(res?.token || "");
  },
  async profile_use({ id, token }) {
    const user = session()?.user?._id;
    if (!user) throw tr("err.notSignedIn");
    store.set("wistv.profile", { user, id, token: token || "" });
    libraryCache = [];
  },
  async library_rewind({ id }) {
    const key = needKey(tr("err.loginLibrary"));
    const found = libraryCache.find((i) => i._id === id);
    if (!found) throw tr("err.notInHistory");
    const item = structuredClone(found);
    item.state = { ...(item.state || {}), timeOffset: 0 };
    item._mtime = nowIso();
    await libraryPut(key, item);
    Object.assign(found, item);
  },
  async library_toggle({ meta }) {
    const key = needKey(tr("err.loginLibrary"));
    if (!meta?.id) throw tr("err.noId");
    const now = nowIso();
    const item = structuredClone(libraryCache.find((i) => i._id === meta.id) || newItem(meta.id, meta.name, meta.type, meta.poster, now));
    const inLib = !item.removed && !item.temp;
    item.removed = inLib;
    item.temp = false;
    item._mtime = now;
    await libraryPut(key, item);
    return !inLib;
  },
  async addon_install({ url }) {
    const key = needKey(tr("err.loginInstall"));
    let u = String(url || "").trim();
    if (u.startsWith("stremio://")) u = "https://" + u.slice(10);
    if (!/^https?:\/\//.test(u)) throw tr("err.addonUrl");
    let manifest;
    try { manifest = await getJson(u); } catch (e) { throw tr("err.manifest", { e }); }
    if (!manifest?.id) throw tr("err.notManifest");
    const list = await rawCollection(key);
    if (list.some((a) => a.transportUrl === u)) throw tr("err.alreadyInstalled", { name: manifest.name || manifest.id });
    const entry = { transportUrl: u, transportName: "", manifest, flags: { official: false, protected: false } };
    const i = list.findIndex((a) => a.manifest?.id === manifest.id);
    if (i >= 0 && list[i].flags?.protected) throw tr("err.protectedReplace");
    if (i >= 0) list[i] = entry; else list.push(entry);
    return setCollection(key, list);
  },
  async addon_remove({ url }) {
    const key = needKey(tr("err.loginRemove"));
    const list = await rawCollection(key);
    const i = list.findIndex((a) => a.transportUrl === url);
    if (i < 0) throw tr("err.addonMissing");
    if (list[i].flags?.protected) throw tr("err.protectedRemove");
    list.splice(i, 1);
    return setCollection(key, list);
  },
  async addon_move({ url, delta }) {
    const key = needKey(tr("err.loginOrder"));
    const list = await rawCollection(key);
    const i = list.findIndex((a) => a.transportUrl === url);
    if (i < 0) throw tr("err.addonMissing");
    const t = Math.max(0, Math.min(list.length - 1, i + delta));
    if (t === i) return loadAddons(true);
    const [item] = list.splice(i, 1);
    list.splice(t, 0, item);
    return setCollection(key, list);
  },
  async addon_discover() {
    const lists = await Promise.all(COLLECTIONS.map((u) => getJson(u).catch(() => [])));
    const out = lists.flat().filter((a, i, all) => a && /^https?:/.test(a.transportUrl || "") && all.findIndex((b) => b.transportUrl === a.transportUrl) === i);
    if (!out.length) throw tr("err.addonsLoad");
    return out;
  },
  async open_url({ url }) { window.open(url, "_blank", "noopener"); },
  async startup_open() {
    const u = new URLSearchParams(location.search).get("open");
    return u && /^https?:\/\//.test(u) ? u : null;
  },
  play,
  async player_thumb({ at }) {
    const prev = P.thumbChain;
    let release;
    P.thumbChain = new Promise((r) => { release = r; });
    await prev;
    try { return await thumbOnce(at); } finally { release(); }
  },
  async player_command(args) { return command(args); },
  async player_set(args) { return setProp(args); },
  async player_fill({ mode }) {
    P.fit = { fit: "contain", zoom: "cover", fill: "fill" }[mode] || "contain";
    layoutVideo();
    return null;
  },
  async player_stop() { if (!P.finished) finish({}); },
  player_fullscreen: fullscreen,
  async player_mini({ on }) {
    const v = P.video;
    if (!v || !document.pictureInPictureEnabled) return false;
    try {
      if (on && document.pictureInPictureElement !== v) await v.requestPictureInPicture();
      else if (!on && document.pictureInPictureElement) await document.exitPictureInPicture();
    } catch (e) {}
    return !!document.pictureInPictureElement;
  },
  async player_mini_state() { return { ok: !!document.pictureInPictureEnabled, on: !!document.pictureInPictureElement }; },
  async player_mini_sync() {},
  async window_drag() {},
  async server_status({ force } = {}) {
    const base = await serverBase(!!force);
    return { linked: !!base, online: await serverAlive(base), manual: !!store.get("wistv.server") };
  },
};
