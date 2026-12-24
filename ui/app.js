import "./activity.js";
import { web, onWebEvent } from "./web.js";
import { t as tr, setLang, savedLang, getLang, formatDate, LANGS, errText, serverText, locale, hasKey } from "./i18n.js";

setLang(savedLang());

const TAURI = window.__TAURI__;
const EXT_VIDEO = !!TAURI && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
const TOUCH = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
const PHONE_APP = !!TAURI && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const ANDROID = /Android/i.test(navigator.userAgent);
const SEE_THROUGH = !!TAURI && /Windows/.test(navigator.userAgent);
const MINI_CLASS = !TAURI ? null : ANDROID ? "pip" : PHONE_APP ? null : "mini";
const LG_TV = !!window.__wistvLg;
const TV_APP = LG_TV || (!!TAURI && ANDROID && !window.matchMedia("(any-pointer: coarse)").matches);
if (TV_APP) document.documentElement.classList.add("tv");
const listen = (name, fn) => (TAURI ? TAURI.event.listen(name, fn) : onWebEvent(name, fn));

const JUNK = new Set(["null", "undefined", ""]);
const junk = (v) => typeof v === "string" && JUNK.has(v.trim().toLowerCase());
function tidy(m) {
  if (!m || typeof m !== "object") return m;
  for (const [k, v] of Object.entries(m)) {
    if (junk(v)) delete m[k];
    else if (Array.isArray(v) && v.every((x) => x == null || typeof x === "string")) m[k] = v.filter((x) => x != null && !junk(x));
  }
  for (const v of Array.isArray(m.videos) ? m.videos : []) {
    for (const [k, x] of Object.entries(v || {})) if (junk(x)) delete v[k];
  }
  return m;
}

const call = (cmd, args = {}) => {
  if (!TAURI && typeof web[cmd] !== "function") return Promise.reject(new Error(tr("web.unsupported", { cmd })));
  const p = (TAURI ? TAURI.core.invoke(cmd, args) : Promise.resolve().then(() => web[cmd](args))).catch((e) => {
    if (e instanceof Error) { e.message = errText(e); throw e; }
    throw errText(e);
  });
  if (cmd === "catalog") return p.then((list) => list.map(tidy));
  if (cmd === "meta") return p.then(tidy);
  return p;
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const FOCUS_SEL = "button, input, select, a, [tabindex]";
const focusKey = (el) => `${el.tagName}|${el.type || ""}|${(el.type === "range" ? el.getAttribute("aria-label") : el.textContent || el.getAttribute("aria-label")) || ""}`.slice(0, 120);

function focusMark(el) {
  const cur = document.activeElement;
  if (!TV_APP || !cur || cur === el || !el.contains(cur)) return null;
  const all = [...el.querySelectorAll(FOCUS_SEL)];
  return { i: all.indexOf(cur), n: all.length, key: focusKey(cur), tops: [el, ...el.querySelectorAll(".pl-col")].map((x) => x.scrollTop) };
}

function focusBack(el, mark) {
  if (!mark || mark.i < 0 || !el.isConnected || el.contains(document.activeElement)) return;
  const all = [...el.querySelectorAll(FOCUS_SEL)];
  const near = all.map((x, i) => [x, Math.abs(i - mark.i)]).filter(([x]) => focusKey(x) === mark.key && !x.disabled).sort((a, b) => a[1] - b[1])[0]?.[0];
  const to = near || (el.id !== "view" && all.length === mark.n ? all[mark.i] : null);
  if (!to) return;
  [el, ...el.querySelectorAll(".pl-col")].forEach((x, i) => { if (mark.tops[i]) x.scrollTop = mark.tops[i]; });
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function put(el, ...kids) {
  const mark = focusMark(el);
  el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
  focusBack(el, mark);
  return el;
}

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  film: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" stroke="currentColor" stroke-width="2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-8.5 8.5M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/></svg>',
  back10: '<svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 3.5v4.2h4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="15.6" text-anchor="middle" font-size="7.6" font-weight="700" fill="currentColor" font-family="Segoe UI, sans-serif">10</text></svg>',
  fwd10: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M20 3.5v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="15.6" text-anchor="middle" font-size="7.6" font-weight="700" fill="currentColor" font-family="Segoe UI, sans-serif">10</text></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M5 5.2v13.6a.9.9 0 0 0 1.4.75l9.6-6.8a.9.9 0 0 0 0-1.5L6.4 4.45A.9.9 0 0 0 5 5.2Z" fill="currentColor"/><rect x="16.6" y="4.5" width="2.6" height="15" rx="1.1" fill="currentColor"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.6l4.9 4V5.5L7.6 9.5H4Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.6l4.9 4V5.5L7.6 9.5H4Z" fill="currentColor"/><path d="m15.5 9.5 5 5m0-5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  cc: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.4 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  speed: '<svg viewBox="0 0 24 24"><path d="M4.6 17.5a8.5 8.5 0 1 1 14.8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m12 13.5 4-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.6" fill="currentColor"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 6.8-1.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  fill: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10.5V9h2M17 13.5V15h-2M17 10.5V9h-2M7 13.5V15h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="7.5" y="9.5" width="9" height="5" rx="1" fill="currentColor"/></svg>',
  crop: '<svg viewBox="0 0 24 24"><path d="M7 3v12a2 2 0 0 0 2 2h12M3 7h12a2 2 0 0 1 2 2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
  pip: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  unfull: '<svg viewBox="0 0 24 24"><path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></g></svg>',
  source: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4" width="17" height="6" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3.5" y="14" width="17" height="6" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 7h.01M7 17h.01" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  list: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="12" height="8.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M18.5 7v9.5a2 2 0 0 1-2 2H6.5M3.5 17h0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6.5 6.5 11 11m0-11-11 11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M12 3.2v1.6M6.2 16.6v-5.4a5.8 5.8 0 0 1 11.6 0v5.4l1.7 1.9H4.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.8 21a2.4 2.4 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  tv: '<svg viewBox="0 0 24 24"><rect x="2.8" y="6.2" width="18.4" height="12.6" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m8.4 2.6 3.6 3.4 3.6-3.4M8 21.4h8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cast: '<svg viewBox="0 0 24 24"><path d="M3 7V5.8A2.8 2.8 0 0 1 5.8 3h12.4A2.8 2.8 0 0 1 21 5.8v12.4a2.8 2.8 0 0 1-2.8 2.8H15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M3 17.6A3.4 3.4 0 0 1 6.4 21M3 13.4A7.6 7.6 0 0 1 10.6 21M3 9.2A11.8 11.8 0 0 1 14.8 21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 19.5c.6-3.3 3-5.2 6-5.2s5.4 1.9 6 5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M15.5 5.6a3.1 3.1 0 0 1 0 5.9M17.6 14.6c1.8.6 3 2.2 3.4 4.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  cog: '<svg viewBox="0 0 24 24"><path d="M9.72 4.64 9.97 2.4h4.06l.25 2.24 1.31.55 1.76-1.41 2.87 2.87-1.41 1.76.55 1.31 2.24.25v4.06l-2.24.25-.55 1.31 1.41 1.76-2.87 2.87-1.76-1.41-1.31.55-.25 2.24H9.97l-.25-2.24-1.31-.55-1.76 1.41-2.87-2.87 1.41-1.76-.55-1.31-2.24-.25V9.97l2.24-.25.55-1.31-1.41-1.76 2.87-2.87 1.76 1.41Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
};

const TYPES = new Set(["movie", "series", "channel", "tv", "anime"]);
const typeLabel = (k) => (TYPES.has(k) ? tr(`type.${k}`) : undefined);
const catName = (addon, cat) => {
  const key = `cat.${String(addon?.manifest?.id || "").replace(/\W/g, "_")}_${String(cat.id || "").replace(/\W/g, "_")}`;
  return hasKey(key) ? tr(key) : cat.name || cat.id;
};

const app = {
  user: null,
  profiles: { active: "main", list: [] },
  guest: false,
  addons: [],
  library: [],
  stack: [],
  heroTimer: null,
  previewTimer: null,
};

const isImdb = (id) => typeof id === "string" && /^tt\d+$/.test(id);
const bgOf = (m) => m.background || (isImdb(m.id) ? `https://images.metahub.space/background/medium/${m.id}/img` : m.poster);
const PORTRAIT = window.matchMedia("(orientation: portrait) and (max-width: 760px)");
const posterArt = (m) => (isImdb(m.id) ? `https://images.metahub.space/poster/large/${m.id}/img` : m.poster || bgOf(m));
const artOf = (m) => (PORTRAIT.matches ? posterArt(m) : bgOf(m));
const thumbOf = (m) => String(bgOf(m) || "").replace(/(images\.metahub\.space\/background\/)(medium|large)\//, "$1small/");
const logoOf = (m) => m.logo || (isImdb(m.id) ? `https://images.metahub.space/logo/medium/${m.id}/img` : null);
const yearOf = (m) => m.releaseInfo || (m.released ? String(m.released).slice(0, 4) : m.year || "");

function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

let toastTimer;
function toast(msg, bad = false) {
  const t = $("#toast");
  t.textContent = String(msg);
  t.classList.toggle("bad", bad);
  t.hidden = false;
  t.style.animation = "none";
  void t.offsetWidth;
  t.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), bad ? 6000 : 3200);
}

const bd = { front: "a", url: null, item: null };
function showArt(m) {
  bd.item = m;
  setBackdrop(artOf(m));
}
PORTRAIT.addEventListener?.("change", () => { if (bd.item) setBackdrop(artOf(bd.item)); });
function setBackdrop(url) {
  if (!url || url === bd.url) return;
  bd.url = url;
  const img = new Image();
  img.onload = () => {
    if (bd.url !== url) return;
    const next = bd.front === "a" ? "b" : "a";
    const nextEl = $(`#bd-${next}`), curEl = $(`#bd-${bd.front}`);
    nextEl.style.backgroundImage = `url("${url}")`;
    nextEl.classList.add("on");
    curEl.classList.remove("on");
    bd.front = next;
  };
  img.src = url;
}

function image(src, alt, onFail) {
  const img = h("img", { alt: alt || "", loading: "lazy", decoding: "async", draggable: "false" });
  img.onload = () => img.classList.add("ok");
  img.onerror = () => { img.remove(); onFail && onFail(); };
  if (src) img.src = src; else queueMicrotask(() => img.onerror());
  return img;
}

function titleBlock(m, cls = "title-text") {
  const wrap = h("div");
  const fallback = () => put(wrap, h("h1", { class: cls }, m.name));
  const src = logoOf(m);
  if (src) {
    const img = h("img", { class: "logo-img", alt: m.name, draggable: "false" });
    img.onerror = fallback;
    img.src = src;
    wrap.append(img);
  } else fallback();
  return wrap;
}

function metaLine(m) {
  const parts = [];
  if (m.imdbRating) parts.push(h("span", { class: "imdb" }, `IMDb ${m.imdbRating}`));
  const y = yearOf(m);
  if (y) parts.push(h("span", {}, y));
  if (m.runtime) parts.push(h("span", {}, m.runtime));
  if (m.type) parts.push(h("span", {}, typeLabel(m.type) || m.type));
  const genres = (m.genres || m.genre || []).slice(0, 3);
  if (genres.length) parts.push(h("span", {}, genres.join(" · ")));
  const out = h("div", { class: "meta-line" });
  parts.forEach((p, i) => { if (i) out.append(h("i", { class: "dot" })); out.append(p); });
  return out;
}

function catalogsOf(filterType, { search = false } = {}) {
  const out = [];
  for (const addon of app.addons) {
    for (const cat of addon.manifest.catalogs || []) {
      const extras = cat.extra || [];
      const hasSearch = extras.some((e) => e.name === "search") || (cat.extraSupported || []).includes("search");
      const required = extras.some((e) => e.isRequired) || (cat.extraRequired || []).length > 0;
      if (filterType && cat.type !== filterType) continue;
      if (search) { if (hasSearch) out.push({ addon, cat }); continue; }
      if (required) continue;
      out.push({ addon, cat });
    }
  }
  return out;
}

const libItems = () => app.library.filter((i) => !i.removed && !i.temp);
const continueItems = (fresh = new Map()) =>
  app.library
    .filter((i) => (!i.removed || i.temp) && i.state && (i.state.timeOffset > 0 || fresh.has(i._id)))
    .map((i) => ({ i, at: fresh.get(i._id)?.latest || String(i.state.lastWatched || "") }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((x) => x.i);

const NOTIF_FRESH_MS = 6 * 60 * 60 * 1000;
const notifSeen = () => pref("notifSeen", {}) || {};

function seenNotif(id) {
  const map = { ...notifSeen(), [id]: new Date().toISOString() };
  const keep = Object.entries(map).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 300);
  setPref("notifSeen", Object.fromEntries(keep));
}

async function episodeList(id) {
  const key = `eps:${id}`;
  const hit = cacheGet(key);
  if (hit && Array.isArray(hit.v) && Date.now() - hit.at < NOTIF_FRESH_MS) return hit.v;
  try {
    const m = await call("meta", { kind: "series", id });
    const eps = (m?.videos || []).filter((v) => v.id && v.released && (v.season ?? 0) > 0)
      .map((v) => ({ id: v.id, season: v.season, episode: v.episode ?? v.number, released: v.released }));
    cacheSet(key, eps);
    return eps;
  } catch (e) {
    return hit && Array.isArray(hit.v) ? hit.v : null;
  }
}

async function freshEpisodes() {
  const seen = notifSeen();
  const now = Date.now();
  const items = app.library
    .filter((i) => i.type === "series" && (!i.removed || i.temp) && i.state?.lastWatched && !i.state.noNotif)
    .sort((a, b) => String(b.state.lastWatched).localeCompare(String(a.state.lastWatched)))
    .slice(0, 40);
  const out = new Map();
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const it = items[next++];
      const eps = await episodeList(it._id);
      if (!eps) continue;
      const ref = Math.max(Date.parse(it.state.lastWatched) || 0, Date.parse(seen[it._id] || "") || 0);
      const list = eps.filter((v) => { const t = Date.parse(v.released); return t > ref && t <= now; }).sort(epSort);
      if (!list.length) continue;
      const latest = list.map((v) => new Date(v.released).toISOString()).sort().pop();
      out.set(it._id, { count: list.length, first: list[0], latest });
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, items.length) }, worker));
  return out;
}

async function dismissContinue(li) {
  seenNotif(li._id);
  refreshBell();
  if (!(li.state?.timeOffset > 0)) return;
  try {
    await call("library_rewind", { id: li._id });
    li.state = { ...li.state, timeOffset: 0 };
    saveBoot();
  } catch (e) {
    toast(e, true);
  }
}
const libEntry = (id) => app.library.find((i) => i._id === id);
const inLibrary = (id) => { const e = libEntry(id); return !!e && !e.removed && !e.temp; };

const CACHE = "wistv.cache.";
const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(CACHE + k)); } catch (e) { return null; } };
function cacheSet(k, v) {
  const value = JSON.stringify({ at: Date.now(), v });
  try { localStorage.setItem(CACHE + k, value); return; } catch (e) {}
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(CACHE + "cat:")) localStorage.removeItem(key);
    localStorage.setItem(CACHE + k, value);
  } catch (e) {}
}
function cacheClear() {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(CACHE)) localStorage.removeItem(key); } catch (e) {}
}

const bootKey = () => `boot:${app.user?._id || app.user?.email || "guest"}${app.profiles.active === "main" ? "" : `:${app.profiles.active}`}`;
const saveBoot = () => cacheSet(bootKey(), { addons: app.addons, library: app.library });

const PROFILE_COLORS = ["#e50914", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#64748b"];
const MAX_PROFILES = 8;
const NO_PROFILES = () => ({ active: "main", list: [] });
const profilesKey = () => `profiles:${app.user?._id || app.user?.email || ""}`;
const profileName = (p) => p.name || app.user?.fullname || String(app.user?.email || "").split("@")[0] || tr("pf.main");
const currentProfile = () => app.profiles.list.find((p) => p.id === app.profiles.active) || { id: "main", name: "", color: 0, locked: false };
const hasProfiles = () => app.profiles.list.length > 1 || app.profiles.list.some((p) => p.locked);
const firstLetter = (n) => ([...String(n).trim()][0] || "?").toUpperCase();

function newProfileId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}

function profileFace(p, cls = "pf-face") {
  return h("span", { class: cls, style: `background:${PROFILE_COLORS[p.color] || PROFILE_COLORS[0]}` },
    firstLetter(profileName(p)),
    p.locked ? h("i", { class: "pf-lock", html: ICON.lock }) : null);
}

function paintAvatar() {
  const a = $("#avatar");
  if (!a) return;
  const on = !!app.user && hasProfiles();
  const p = currentProfile();
  a.textContent = on ? firstLetter(profileName(p)) : initial();
  a.style.background = on ? PROFILE_COLORS[p.color] || "" : "";
  a.setAttribute("aria-label", on ? tr("nav.profile", { name: profileName(p) }) : tr("nav.account"));
}

async function loadProfiles() {
  const hit = cacheGet(profilesKey());
  app.profiles = Array.isArray(hit?.v?.list) ? hit.v : NO_PROFILES();
  const fresh = call("profiles").then((v) => {
    app.profiles = v && Array.isArray(v.list) ? v : NO_PROFILES();
    cacheSet(profilesKey(), app.profiles);
    paintAvatar();
  }, () => {});
  if (!hit) await Promise.race([fresh, new Promise((r) => setTimeout(r, 4000))]);
  else await Promise.race([fresh, new Promise((r) => setTimeout(r, 1200))]);
  paintAvatar();
}

function followViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement.style;
  const sync = () => { root.setProperty("--vvh", `${Math.round(vv.height)}px`); root.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`); };
  vv.addEventListener("resize", sync);
  vv.addEventListener("scroll", sync);
  sync();
}
followViewport();

function followTopbar() {
  const bar = document.getElementById("topbar");
  if (!bar || typeof ResizeObserver === "undefined") return;
  const sync = () => document.documentElement.style.setProperty("--topbar-h", `${Math.round(bar.getBoundingClientRect().height)}px`);
  new ResizeObserver(sync).observe(bar);
  sync();
}
followTopbar();

function layer(cls, onBack) {
  const el = h("div", { class: `layer ${cls}` });
  el._back = onBack;
  el.addEventListener("focusin", (e) => {
    if (!TOUCH || !e.target.matches("input, textarea")) return;
    setTimeout(() => e.target.closest(".pf-card, .room-card, .layer > *")?.querySelector(".pf-row, .room-send")?.scrollIntoView({ block: "nearest" }), 350);
  });
  document.body.append(el);
  return el;
}

const topLayer = () => { const all = $$(".layer"); return all[all.length - 1] || null; };

function pinPrompt({ face, title, check }) {
  return new Promise((resolve) => {
    let digits = "";
    let busy = false;
    const dots = h("div", { class: "pin-dots" });
    const msg = h("p", { class: "pin-msg" });
    const done = (v) => { document.removeEventListener("keydown", onKey, true); box.remove(); resolve(v); };
    const box = layer("pin-layer", () => done(null));
    const paint = () => put(dots, ...Array.from({ length: 6 }, (_, i) => h("i", { class: i < digits.length ? "on" : "" })));
    const submit = async () => {
      busy = true;
      msg.textContent = tr("pf.checking");
      msg.classList.remove("bad");
      try { done(await check(digits)); }
      catch (e) {
        digits = "";
        paint();
        msg.textContent = String(e);
        msg.classList.add("bad");
        dots.classList.remove("shake");
        void dots.offsetWidth;
        dots.classList.add("shake");
      }
      busy = false;
    };
    const press = (k) => {
      if (busy) return;
      if (k === "del") digits = digits.slice(0, -1);
      else if (digits.length < 6) digits += k;
      paint();
      if (digits.length === 6) submit();
    };
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); press(e.key); }
      else if (e.key === "Backspace" && digits) { e.preventDefault(); e.stopPropagation(); press("del"); }
    };
    document.addEventListener("keydown", onKey, true);
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "cancel", "0", "del"];
    const pad = h("div", { class: "pin-pad" }, keys.map((k) =>
      h("button", { class: `pin-key focusable ${k.length > 1 ? "fn" : ""}`, onclick: () => (k === "cancel" ? done(null) : press(k)) },
        k === "del" ? "⌫" : k === "cancel" ? tr("common.cancel") : k)));
    put(box, h("div", { class: "pin-card" }, profileFace(face, "pf-face big"), h("h2", {}, title), dots, msg, pad));
    paint();
    $(".pin-key", pad)?.focus({ preventScroll: true });
  });
}

const unlockPrompt = (p, title) => pinPrompt({ face: p, title: title || tr("pf.enterPin", { name: profileName(p) }), check: (pin) => call("profile_unlock", { id: p.id, pin }) });

async function switchProfile(p, token, startup) {
  await flushPrefs();
  try { await call("profile_use", { id: p.id, token }); }
  catch (e) { toast(e, true); return false; }
  app.profiles.active = p.id;
  cacheSet(profilesKey(), app.profiles);
  paintAvatar();
  syncPrefs();
  if (startup) return true;
  if (pl.open) closePlayer();
  const hit = cacheGet(bootKey());
  app.library = Array.isArray(hit?.v?.library) ? hit.v.library : [];
  clearBell();
  go("home");
  toast(tr("pf.switched", { name: profileName(p) }));
  refreshLibrary().then(() => {
    const cur = app.stack[app.stack.length - 1];
    if (cur?.route === "home" && !pl.open && $("#sheet").hidden && !topLayer()) render();
    refreshBell();
  });
  return true;
}

function openProfiles({ startup = false, manage = false } = {}) {
  return new Promise((resolve) => {
    let managing = manage;
    const close = (v) => { box.remove(); resolve(v); };
    const box = layer("pf-layer", startup ? () => {} : () => close(false));
    const choose = async (p) => {
      let token = "";
      if (p.locked) {
        token = await unlockPrompt(p);
        if (token === null) return;
      }
      if (!startup && p.id === app.profiles.active && !p.locked) { close(true); return; }
      if (await switchProfile(p, token, startup)) close(true);
    };
    const draw = () => {
      const tiles = app.profiles.list.map((p) =>
        h("button", { class: `pf-tile focusable ${p.id === app.profiles.active ? "on" : ""}`, onclick: () => (managing ? editProfile(p).then(draw) : choose(p)) },
          profileFace(p), h("span", { class: "pf-name" }, profileName(p)), managing ? h("span", { class: "pf-edit" }, tr("pf.edit")) : null));
      if (managing && app.profiles.list.length < MAX_PROFILES) {
        tiles.push(h("button", { class: "pf-tile add focusable", onclick: () => editProfile(null).then(draw) },
          h("span", { class: "pf-face add" }, "+"), h("span", { class: "pf-name" }, tr("pf.add"))));
      }
      const actions = [h("button", { class: "btn focusable", onclick: () => { managing = !managing; draw(); } }, managing ? tr("common.done") : tr("set.profilesManage"))];
      if (startup) actions.push(h("button", { class: "btn focusable", onclick: async () => { await logout(); close(false); } }, tr("set.logout")));
      else actions.push(h("button", { class: "btn focusable", onclick: () => close(false) }, tr("common.close")));
      put(box, h("div", { class: "pf-screen" },
        h("h1", {}, managing ? tr("set.profilesManage") : tr("pf.who")),
        managing ? h("p", { class: "hint" }, tr("pf.manageHint")) : null,
        h("div", { class: "pf-grid" }, tiles),
        h("div", { class: "pf-actions" }, actions)));
      ($(".pf-tile.on", box) || $(".pf-tile", box))?.focus({ preventScroll: true });
    };
    draw();
  });
}

function editProfile(p) {
  return new Promise(async (resolve) => {
    const isNew = !p;
    const tokens = {};
    if (p?.locked) {
      const t = await unlockPrompt(p, tr("pf.enterPinEdit", { name: profileName(p) }));
      if (t === null) { resolve(false); return; }
      tokens[p.id] = t;
    }
    const draft = { id: p?.id || newProfileId(), name: p?.name || "", color: p ? p.color : app.profiles.list.length % PROFILE_COLORS.length, locked: !!p?.locked };
    let pin;
    let armed = false;
    const close = (v) => { box.remove(); resolve(v); };
    const box = layer("pf-layer edit", () => close(false));
    const nameInput = h("input", { class: "pf-input", maxlength: "20", value: draft.name, placeholder: draft.id === "main" ? profileName({ name: "" }) : tr("pf.namePh"), autocomplete: "off" });
    const msg = h("p", { class: "pin-msg" });
    const lockedNow = () => (pin === undefined ? draft.locked : typeof pin === "string");
    const setPin = async () => {
      const first = await pinPrompt({ face: { ...draft, locked: false }, title: tr("pf.setPin6"), check: async (d) => d });
      if (first === null) return;
      const again = await pinPrompt({ face: { ...draft, locked: false }, title: tr("pf.repeatPin"), check: async (d) => { if (d !== first) throw tr("pf.pinMismatch"); return d; } });
      if (again === null) return;
      pin = first;
      draw();
      $(".pf-pin .btn", box)?.focus({ preventScroll: true });
    };
    const save = async (remove) => {
      const name = nameInput.value.trim();
      if (!remove && !name && draft.id !== "main") { msg.textContent = tr("pf.needName"); msg.classList.add("bad"); nameInput.focus(); return; }
      const base = app.profiles.list.length ? app.profiles.list : [{ id: "main", name: "", color: 0 }];
      const others = base.map((x) => ({ id: x.id, name: x.name, color: x.color }));
      let list;
      if (remove) list = others.filter((x) => x.id !== draft.id);
      else {
        const mine = { id: draft.id, name, color: draft.color };
        if (pin !== undefined) mine.pin = pin;
        list = isNew ? [...others, mine] : others.map((x) => (x.id === draft.id ? mine : x));
      }
      const before = app.profiles.active;
      msg.textContent = tr("common.saving");
      msg.classList.remove("bad");
      try {
        const saved = await call("profiles_save", { list, tokens });
        app.profiles = saved && Array.isArray(saved.list) ? saved : app.profiles;
        cacheSet(profilesKey(), app.profiles);
        if (!remove && draft.id === app.profiles.active && pin !== undefined) {
          const token = typeof pin === "string" ? await call("profile_unlock", { id: draft.id, pin }) : "";
          await call("profile_use", { id: draft.id, token });
        }
        paintAvatar();
        close(true);
        if (app.profiles.active !== before) switchProfile(currentProfile(), "", false);
      } catch (e) { msg.textContent = String(e); msg.classList.add("bad"); }
    };
    const draw = () => {
      const swatches = PROFILE_COLORS.map((c, i) =>
        h("button", { class: `pf-swatch focusable ${i === draft.color ? "on" : ""}`, style: `background:${c}`, "aria-label": tr("pf.color", { n: i + 1 }), onclick: () => { draft.color = i; draw(); $(".pf-swatch.on", box)?.focus({ preventScroll: true }); } }));
      const pinButtons = lockedNow()
        ? [h("button", { class: "btn focusable", onclick: setPin }, tr("pf.changePin")), h("button", { class: "btn focusable", onclick: () => { pin = null; draw(); } }, tr("pf.removePin"))]
        : [h("button", { class: "btn focusable", onclick: setPin }, tr("pf.setPin"))];
      const del = !isNew && draft.id !== "main"
        ? h("button", { class: `btn danger focusable ${armed ? "armed" : ""}`, onclick: () => { if (!armed) { armed = true; draw(); $(".btn.danger", box)?.focus(); return; } save(true); } },
          armed ? tr("pf.confirmDelete") : tr("pf.delete"))
        : null;
      put(box, h("div", { class: "pf-card" },
        profileFace({ ...draft, name: nameInput.value.trim() || draft.name, locked: lockedNow() }, "pf-face big"),
        h("h2", {}, isNew ? tr("pf.add") : tr("pf.editTitle")),
        h("label", { class: "pf-label" }, tr("pf.name")), nameInput,
        h("label", { class: "pf-label" }, tr("pf.colorLabel")), h("div", { class: "pf-swatches" }, swatches),
        h("label", { class: "pf-label" }, tr("pf.pin")),
        h("p", { class: "hint" }, lockedNow() ? tr("pf.lockedHint") : tr("pf.openHint")),
        h("div", { class: "pf-row pf-pin" }, pinButtons),
        armed ? h("p", { class: "pin-msg bad" }, tr("pf.deleteWarn", { name: profileName(p) })) : null,
        msg,
        h("div", { class: "pf-row end" }, del, h("button", { class: "btn focusable", onclick: () => close(false) }, tr("common.cancel")), h("button", { class: "btn primary focusable", onclick: () => save(false) }, tr("common.save")))));
    };
    nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") save(false); });
    draw();
    nameInput.focus({ preventScroll: true });
  });
}

async function logout() {
  roomStop(room.host);
  castStop();
  castEnd();
  castStore("wistv.castTicket", null);
  if (pl.open) closePlayer();
  await flushPrefs();
  try { await call("logout"); } catch (e) {}
  cacheClear();
  app.user = null;
  app.profiles = NO_PROFILES();
  app.library = [];
  app.addons = [];
  clearBell();
  paintAvatar();
  loadPrefs();
  go("login", {}, true);
}

let profileGate = null;
let startupDone = null;
const startedUp = new Promise((resolve) => { startupDone = resolve; });

async function startSignedIn() {
  await loadProfiles();
  if (hasProfiles()) {
    const gate = (profileGate = openProfiles({ startup: true }));
    await gate;
    if (profileGate === gate) profileGate = null;
  }
  if (!app.user) return;
  syncPrefs();
  await boot();
}

async function refreshLibrary() {
  try { app.library = await call("library"); saveBoot(); } catch (e) { app.library = []; }
}

const LIGHT = ["id", "type", "name", "poster", "posterShape", "background", "logo", "description", "releaseInfo", "year", "imdbRating", "genres", "genre", "runtime", "released"];
const light = (m) => Object.fromEntries(LIGHT.filter((k) => m[k] != null).map((k) => [k, m[k]]));
const CATALOG_FRESH_MS = 30 * 60 * 1000;

function cachedCatalog(addon, cat) {
  const key = `cat:${addon.transportUrl}|${cat.type}|${cat.id}`;
  const fresh = () => call("catalog", { url: addon.transportUrl, kind: cat.type, id: cat.id, extra: [] })
    .then((list) => { const items = list.slice(0, 100).map(light); cacheSet(key, items); return items; });
  const hit = cacheGet(key);
  if (hit && Array.isArray(hit.v) && hit.v.length) {
    if (Date.now() - hit.at > CATALOG_FRESH_MS) fresh().catch(() => {});
    return Promise.resolve(hit.v);
  }
  return fresh();
}

function card(m, shape = "poster", opts = {}) {
  const art = h("div", { class: "art" });
  const fallback = h("div", { class: "fallback" }, m.name);
  const src = shape === "wide" ? thumbOf(m) : m.poster;
  art.append(image(src, m.name, () => art.append(fallback)));
  if (opts.badge) art.append(h("span", { class: "card-badge" }, opts.badge));
  if (shape === "wide") {
    const label = h("div", { class: "label" }, opts.label || m.name);
    if (opts.progress != null) {
      label.classList.add("has-progress");
      art.append(label, h("div", { class: "progress" }, h("i", { style: `width:${Math.max(3, Math.min(100, opts.progress * 100))}%` })));
    } else art.append(label);
  }
  const cap = shape === "wide" ? null : h("div", { class: "cap" }, m.name, yearOf(m) ? h("small", {}, yearOf(m)) : null);
  const el = h("button", { class: `card ${shape} focusable`, title: m.name }, art, cap);
  el.addEventListener("click", opts.onClick || (() => go("detail", { kind: m.type, id: m.id, video: opts.video })));
  if (opts.onDismiss) {
    const x = h("span", { class: "card-x", role: "button", "aria-label": tr("home.removeHistory"), title: tr("home.removeHistory"), html: ICON.close });
    const dismiss = (e) => { e.preventDefault(); e.stopPropagation(); opts.onDismiss(el); };
    x.addEventListener("pointerdown", (e) => e.stopPropagation());
    x.addEventListener("click", dismiss);
    el.addEventListener("keydown", (e) => { if (e.key === "Delete") dismiss(e); });
    art.append(x);
  }
  if (opts.onFocus) {
    el.addEventListener("focus", () => opts.onFocus(m));
    el.addEventListener("mouseenter", () => opts.onFocus(m));
  }
  return el;
}

function skeletonRow(shape, n = 8) {
  return Array.from({ length: n }, () => h("div", { class: `card ${shape} skeleton` }, h("div", { class: "art" })));
}

const rowWrap = (row) => h("div", { class: "shelf-wrap" },
  h("button", { class: "row-arrow l", tabindex: "-1", "aria-label": tr("common.prev"), html: ICON.left, onclick: () => row.scrollBy({ left: -row.clientWidth * 0.8 }) }),
  row,
  h("button", { class: "row-arrow r", tabindex: "-1", "aria-label": tr("common.next"), html: ICON.right, onclick: () => row.scrollBy({ left: row.clientWidth * 0.8 }) }));

function shelf(title, sub, shape, load, opts = {}) {
  const row = h("div", { class: "row" }, skeletonRow(shape));
  const wrap = rowWrap(row);
  const sec = h("section", { class: "shelf" },
    h("div", { class: "shelf-head" }, h("h2", { class: "shelf-title" }, title), sub ? h("span", { class: "shelf-sub" }, sub) : null),
    wrap);
  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    try {
      const items = await load();
      if (!items.length) { sec.remove(); return; }
      put(row, ...items.map((m) => (opts.render ? opts.render(m) : card(m, shape, opts))));
      opts.onLoaded && opts.onLoaded(items);
    } catch (e) {
      sec.remove();
    }
  };
  if (opts.eager) start();
  else {
    const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "400px" });
    io.observe(sec);
  }
  return sec;
}

function slideDots(dots, idx) {
  const track = dots.firstElementChild;
  if (!track) return;
  const slot = 17;
  const wide = 36;
  const n = track.children.length;
  const full = (n - 1) * slot + wide;
  const view = dots.clientWidth || 140;
  const shift = Math.max(0, Math.min(idx * slot + wide / 2 - view / 2, full - view));
  track.style.transform = `translateX(${-shift}px)`;
  dots.classList.toggle("more-left", shift > 1);
  dots.classList.toggle("more-right", shift < full - view - 1);
}

function setHero(m, info, dots, idx) {
  showArt(m);
  info.dataset.cur = m.id;
  if (!m.description && !m._rich && m.id && m.type) {
    m._rich = true;
    call("meta", { kind: m.type, id: m.id })
      .then((full) => {
        Object.assign(m, full, { _rich: true });
        if (info.isConnected && info.dataset.cur === m.id) setHero(m, info, dots, idx);
      })
      .catch(() => {});
  }
  info.classList.add("fade");
  setTimeout(() => {
    const focusedIdx = $$(".btn", info).indexOf(document.activeElement);
    put(info, 
      h("div", { class: "kicker" }, typeLabel(m.type) || tr("type.featured")),
      titleBlock(m),
      metaLine(m),
      m.description ? h("p", { class: "desc" }, m.description) : null,
      h("div", { class: "actions" },
        h("button", { class: "btn primary focusable", html: `${ICON.play}<span>${tr("home.playNow")}</span>`, onclick: () => go("detail", { kind: m.type, id: m.id, autoplay: true }) }),
        h("button", { class: "btn focusable", html: `${ICON.info}<span>${tr("det.details")}</span>`, onclick: () => go("detail", { kind: m.type, id: m.id }) })));
    if (focusedIdx >= 0) $$(".btn", info)[focusedIdx]?.focus({ preventScroll: true });
    info.classList.remove("fade");
  }, 260);
  if (dots && idx != null) {
    $$("i", dots).forEach((d, i) => d.classList.toggle("on", i === idx));
    slideDots(dots, idx);
  }
}

function renderBrowse(view, filterType) {
  document.body.classList.remove("dim");
  const info = h("div", { class: "hero-info" });
  const dots = h("div", { class: "hero-dots" });
  const hero = h("section", { class: "hero" }, info, dots);
  const shelves = h("div", { class: "shelves" });
  view.append(h("div", { class: "page" }, hero, shelves));

  let featured = [];
  let fi = 0;
  const rotate = () => {
    clearInterval(app.heroTimer);
    app.heroTimer = setInterval(() => {
      if (!featured.length || !document.hasFocus() || pl.open) return;
      fi = (fi + 1) % featured.length;
      setHero(featured[fi], info, dots, fi);
    }, 9000);
  };
  const showFeatured = (k) => {
    if (!featured.length) return;
    clearTimeout(app.previewTimer);
    fi = (k + featured.length) % featured.length;
    setHero(featured[fi], info, dots, fi);
    rotate();
  };
  let touchFrom = null;
  let swipedAt = 0;
  hero.addEventListener("touchstart", (e) => {
    touchFrom = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  hero.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    if (!touchFrom || !t) return;
    const dx = t.clientX - touchFrom.x;
    const dy = t.clientY - touchFrom.y;
    touchFrom = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    swipedAt = Date.now();
    showFeatured(fi + (dx < 0 ? 1 : -1));
  }, { passive: true });
  hero.addEventListener("click", (e) => {
    if (Date.now() - swipedAt < 400) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  const preview = (m) => {
    clearTimeout(app.previewTimer);
    app.previewTimer = setTimeout(() => {
      clearInterval(app.heroTimer);
      setHero(m, info, null, null);
      $$("i", dots).forEach((d) => d.classList.remove("on"));
    }, 420);
  };

  if (!filterType) {
    const hasSeries = app.library.some((i) => i.type === "series" && (!i.removed || i.temp) && i.state?.lastWatched);
    if (continueItems().length || hasSeries) {
      let fresh = new Map();
      const sec = shelf(tr("home.continue"), null, "wide", async () => {
        fresh = await Promise.race([freshEpisodes(), new Promise((r) => setTimeout(() => r(new Map()), 4000))]);
        return continueItems(fresh).slice(0, 20);
      }, {
        eager: true,
        render: (li) => {
          const st = li.state || {};
          const m = { id: li._id, type: li.type, name: plainName(li.name), poster: li.poster };
          const add = fresh.get(li._id);
          const vid = add && !(st.timeOffset > 0) ? add.first.id : st.video_id;
          const ep = li.type === "series" ? epLabelFromId(vid) : "";
          return card(m, "wide", {
            label: ep ? `${m.name} · ${ep}` : m.name,
            progress: st.timeOffset > 0 && st.duration ? st.timeOffset / st.duration : null,
            badge: add ? `+${add.count}` : null,
            onClick: () => go("detail", { kind: li.type, id: li._id, video: vid, autoplay: true }),
            onDismiss: (el) => {
              dismissContinue(li);
              const row = el.parentElement;
              el.classList.add("leaving");
              setTimeout(() => {
                const next = el.nextElementSibling || el.previousElementSibling;
                el.remove();
                if (!row.querySelector(".card")) sec.remove();
                else if (document.activeElement === document.body) next?.focus({ preventScroll: true });
              }, 260);
            },
            onFocus: preview,
          });
        },
      });
      shelves.append(sec);
    }
  }

  const cats = catalogsOf(filterType).filter((c) => filterType || c.cat.type !== "tv").slice(0, 16);
  if (!cats.length) {
    info.append(h("h1", { class: "title-text" }, tr("home.noCatalog")), h("p", { class: "desc" }, tr("home.noCatalogHint")));
  }
  cats.forEach(({ addon, cat }, i) => {
    const shape = i === 0 ? "wide" : "poster";
    const title = catName(addon, cat);
    const sub = `${typeLabel(cat.type) || cat.type} · ${addon.manifest.name}`;
    shelves.append(shelf(title, sub, shape, () => cachedCatalog(addon, cat), {
      eager: i < 2,
      onFocus: preview,
      onLoaded: i === 0 ? (items) => {
        featured = items.filter((m) => m.description || m.background);
        if (!featured.length) featured = items.slice();
        put(dots, h("div", { class: "hero-track" }, ...featured.map((m, k) => h("button", { class: "hero-dot", tabindex: "-1", "aria-label": m.name || tr("home.slide", { n: k + 1 }), onclick: () => showFeatured(k) }, h("i")))));
        fi = 0;
        setHero(featured[0], info, dots, 0);
        rotate();
        queueMicrotask(() => { if (!document.activeElement || document.activeElement === document.body) $(".hero .btn.primary")?.focus({ preventScroll: true }); });
      } : null,
    }));
  });
}

const plainName = (name) => String(name || "").replace(/ · M\d+:T\d+( · .*)?$/, "");

function epLabelFromId(vid) {
  const m = /:(\d+):(\d+)$/.exec(vid || "");
  return m ? tr("ep.label", { s: m[1], e: m[2] }) : "";
}

async function renderDetail(view, { kind, id, video, autoplay }) {
  document.body.classList.remove("dim");
  const page = h("div", { class: "page detail" }, h("div", { class: "spinner", style: "margin-top:40vh" }));
  view.append(page);
  let m;
  try { m = await call("meta", { kind, id }); }
  catch (e) { put(page, h("div", { class: "empty", style: "padding-top:40vh" }, String(e))); return; }
  if (!view.contains(page)) return;
  showArt(m);

  const libBtn = h("button", { class: "btn focusable" });
  const syncLib = () => { libBtn.innerHTML = inLibrary(m.id) ? `${ICON.check}<span>${tr("det.inLibrary")}</span>` : `${ICON.plus}<span>${tr("nav.library")}</span>`; };
  syncLib();
  libBtn.addEventListener("click", async () => {
    try {
      const now = await call("library_toggle", { meta: { id: m.id, name: m.name, type: m.type, poster: m.poster } });
      await refreshLibrary();
      syncLib();
      toast(now ? tr("det.added") : tr("det.removed"));
    } catch (e) { toast(e, true); }
  });

  const videos = (m.videos || []).filter((v) => v.id);
  const isSeries = m.type === "series" || videos.length > 1;
  const entry = libEntry(m.id);
  const lastVid = video || entry?.state?.video_id;

  const playTarget = () => {
    if (!isSeries) return { vid: m.id, label: m.name };
    const v = videos.find((x) => x.id === lastVid) || videos.filter((x) => x.season > 0).sort(epSort)[0] || videos[0];
    return v ? { vid: v.id, label: epName(v), video: v } : { vid: m.id, label: m.name };
  };
  const target = playTarget();
  const resumeMs = entry?.state?.video_id === target.vid ? entry.state.timeOffset : 0;
  const playLabel = resumeMs > 0 ? tr("det.resume", { ep: isSeries && target.video ? epShort(target.video) : "" }).trim() : isSeries && target.video ? tr("det.playEp", { ep: epShort(target.video) }) : tr("det.play");
  const playBtn = h("button", { class: "btn primary focusable", html: `${ICON.play}<span>${playLabel}</span>`, onclick: () => openStreams(m, target.vid, target.label) });

  let trailers = metaTrailers(m);
  const trailerBtn = h("button", { class: "btn focusable", html: `${ICON.film}<span>${tr("det.trailer")}</span>`, onclick: () => openTrailer(trailers, m.name) });
  trailerBtn.hidden = !trailers.length;
  watchStreams(m.type, isSeries ? target.vid : m.id, (e) => {
    const more = mergeTrailers(trailers, streamTrailers(loadedGroups(e)));
    if (more.length === trailers.length) return;
    trailers = more;
    trailerBtn.hidden = false;
  });

  const cast = (m.cast || []).slice(0, 5).join(", ");
  const dir = (m.director || []).join(", ");
  const top = h("section", { class: "detail-top" },
    titleBlock(m),
    metaLine(m),
    m.description ? h("p", { class: "desc" }, m.description) : null,
    cast || dir ? h("div", { class: "credits" }, cast ? h("div", {}, h("b", {}, tr("det.cast") + " "), cast) : null, dir ? h("div", {}, h("b", {}, tr("det.director") + " "), dir) : null) : null,
    h("div", { class: "actions" }, playBtn, trailerBtn, libBtn));
  put(page, top);

  if (isSeries && videos.length) {
    const seasons = [...new Set(videos.map((v) => v.season ?? 0))].sort((a, b) => (a === 0) - (b === 0) || a - b);
    let cur = (videos.find((v) => v.id === target.vid) || {}).season ?? seasons[0];
    const pills = h("div", { class: "seasons" });
    const row = h("div", { class: "row" });
    const epNo = (v) => v.episode ?? v.number;
    const cardOf = (vid) => $$(".card", row).find((c) => c.dataset.vid === vid);
    const reveal = (el, smooth) => {
      const left = el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
      row.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "instant" });
    };
    const drawSeason = (focusVid = target.vid) => {
      put(pills, ...seasons.map((s) => h("button", { class: `pill focusable ${s === cur ? "on" : ""}`, onclick: () => { cur = s; drawSeason(); } }, s === 0 ? tr("ep.special") : tr("ep.season", { n: s }))));
      const eps = videos.filter((v) => (v.season ?? 0) === cur).sort(epSort);
      put(row, ...eps.map((v) => episodeCard(m, v, entry)));
      row.scrollLeft = 0;
      const el = cardOf(focusVid);
      if (el) requestAnimationFrame(() => reveal(el, false));
    };
    drawSeason();
    let jumpTimer = 0;
    let lit = null;
    const jump = h("input", { class: "ep-jump focusable", type: "text", inputmode: "numeric", enterkeyhint: "go", autocomplete: "off", maxlength: "5", placeholder: tr("ep.jump"), "aria-label": tr("ep.jump") });
    const goTo = (focus) => {
      const n = parseInt(jump.value, 10);
      jump.classList.remove("miss");
      if (!Number.isFinite(n)) return;
      const inSeason = (s) => videos.find((v) => (v.season ?? 0) === s && epNo(v) === n);
      const v = inSeason(cur) || seasons.map(inSeason).find(Boolean);
      if (!v) { jump.classList.add("miss"); return; }
      if ((v.season ?? 0) !== cur) { cur = v.season ?? 0; drawSeason(v.id); }
      const el = cardOf(v.id);
      if (!el) return;
      lit?.classList.remove("hit");
      lit = el;
      el.classList.add("hit");
      reveal(el, true);
      if (focus) el.focus({ preventScroll: true });
    };
    jump.addEventListener("input", () => {
      const clean = jump.value.replace(/[^0-9]/g, "");
      if (clean !== jump.value) jump.value = clean;
      clearTimeout(jumpTimer);
      jumpTimer = setTimeout(() => goTo(false), 250);
    });
    jump.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      clearTimeout(jumpTimer);
      goTo(true);
    });
    const tools = videos.length > 12 ? h("div", { class: "ep-tools" }, pills, jump) : pills;
    page.append(h("section", { class: "shelf ep-shelf", style: "padding-bottom:80px" },
      h("div", { class: "shelf-head", style: "padding:0" }, h("h2", { class: "shelf-title" }, tr("ep.list"))),
      tools, rowWrap(row)));
  } else {
    page.lastChild.style.paddingBottom = "80px";
  }

  playBtn.focus({ preventScroll: true });
  if (autoplay) {
    const top = app.stack[app.stack.length - 1];
    if (top && top.params) top.params.autoplay = false;
    openStreams(m, target.vid, target.label);
  }
}

const epSort = (a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0);
const epShort = (v) => tr("ep.short", { s: v.season ?? 0, e: v.episode ?? v.number ?? "?" });
const epName = (v) => `${epShort(v)} · ${v.title || v.name || tr("ep.n", { n: v.episode ?? "" })}`;

function episodeCard(m, v, entry) {
  const thumb = v.thumbnail || thumbOf(m);
  const art = h("div", { class: "art" }, image(thumb, v.title));
  if (entry?.state?.video_id === v.id && entry.state.timeOffset > 0 && entry.state.duration) {
    art.append(h("div", { class: "progress" }, h("i", { style: `width:${Math.min(100, (entry.state.timeOffset / entry.state.duration) * 100)}%` })));
  }
  const released = v.released ? new Date(v.released) : null;
  const future = released && released > new Date();
  const el = h("button", { class: "card ep focusable", "data-vid": v.id },
    art,
    h("div", { class: "ep-num" }, `${tr("ep.n", { n: v.episode ?? v.number ?? "?" })}${future ? " · " + formatDate(released) : ""}`),
    h("div", { class: "ep-title" }, v.title || v.name || ""),
    v.overview || v.description ? h("div", { class: "ep-over" }, v.overview || v.description) : null);
  el.addEventListener("click", () => openStreams(m, v.id, epName(v)));
  return el;
}

function quality(s) {
  const text = `${s.name || ""} ${s.title || ""} ${s.description || ""}`;
  const tags = [];
  if (/2160p|\b4k\b|uhd/i.test(text)) tags.push(["4K", true]);
  else if (/1080p/i.test(text)) tags.push(["1080p", false]);
  else if (/720p/i.test(text)) tags.push(["720p", false]);
  else if (/480p/i.test(text)) tags.push(["480p", false]);
  if (/dolby ?vision|\bdv\b/i.test(text)) tags.push(["DV", false]);
  else if (/hdr/i.test(text)) tags.push(["HDR", false]);
  if (/atmos/i.test(text)) tags.push(["Atmos", false]);
  const size = /(?:💾\s*)?(\d+(?:[.,]\d+)?\s?(?:GB|MB))/i.exec(text);
  const seeds = /👤\s*(\d+)/.exec(text);
  return { tags, size: size ? size[1] : "", seeds: seeds ? seeds[1] : "" };
}

const FMT_RES = ["4K", "1080p", "720p", "SD"];
const FMT_FEATS = [["HDR", /hdr/i], ["DV", /dolby ?vision|\bdv\b/i], ["HEVC", /hevc|\b[xh]\.?265\b/i], ["AV1", /\bav1\b/i], ["Atmos", /atmos/i], ["REMUX", /remux/i], ["WEB", /web-?dl|webrip/i], ["BluRay", /blu-?ray|bdrip|brrip/i]];

function streamFacts(s) {
  const text = `${s.name || ""} ${s.title || ""} ${s.description || ""}`;
  const res = /2160p|\b4k\b|uhd/i.test(text) ? "4K" : /1080p/i.test(text) ? "1080p" : /720p/i.test(text) ? "720p" : /\b(?:480|576|360)p\b|\bsd\b/i.test(text) ? "SD" : "";
  const feats = FMT_FEATS.filter(([, re]) => re.test(text)).map(([k]) => k);
  const ready = !!s.url && !/\bdownload\b|⬇|⏳/i.test(s.name || "");
  return { res, feats, ready };
}

function fmtWant() {
  const [res = "", ready = "", feats = ""] = String(pref("srcfmt", "")).split("|");
  return { res, ready: ready === "1", feats: feats ? feats.split(",") : [] };
}

function setFmtWant(w) {
  setPref("srcfmt", w.res || w.ready || w.feats.length ? `${w.res}|${w.ready ? 1 : ""}|${w.feats.join(",")}` : "");
}

function fmtMatch(f, w = fmtWant()) {
  return (!w.res || f.res === w.res) && (!w.ready || f.ready) && w.feats.every((k) => f.feats.includes(k));
}

function fmtChips(facts, onChange, cls) {
  const w = fmtWant();
  const res = countBy(facts.filter((f) => f.res), (f) => f.res);
  const feats = new Map(FMT_FEATS.map(([k]) => [k, facts.filter((f) => f.feats.includes(k)).length]).filter(([, n]) => n));
  const ready = facts.filter((f) => f.ready).length;
  const flip = (next) => () => { setFmtWant(next); onChange(); };
  const chip = (on, label, n, next) => h("button", { class: `${cls} ${on ? "on" : ""}`, tabindex: cls === "pl-mini" ? "-1" : null, onclick: flip(next) }, n == null ? label : `${label} · ${n}`);
  const out = [];
  for (const r of FMT_RES) if (res.has(r) || w.res === r) out.push(chip(w.res === r, r, res.get(r) || 0, { ...w, res: w.res === r ? "" : r }));
  if (ready && ready < facts.length || w.ready) out.push(chip(w.ready, tr("src.fmtReady"), ready, { ...w, ready: !w.ready }));
  for (const [k, n] of feats) if (n < facts.length || w.feats.includes(k)) out.push(chip(w.feats.includes(k), k, n, { ...w, feats: w.feats.includes(k) ? w.feats.filter((x) => x !== k) : [...w.feats, k] }));
  for (const k of w.feats) if (!feats.has(k)) out.push(chip(true, k, 0, { ...w, feats: w.feats.filter((x) => x !== k) }));
  if (out.length < 2 && !(w.res || w.ready || w.feats.length)) return [];
  if (w.res || w.ready || w.feats.length) out.push(chip(false, tr("src.fmtClear"), null, { res: "", ready: false, feats: [] }));
  return out;
}

function closeSheet() {
  $("#sheet").hidden = true;
  $("#scrim").hidden = true;
  $("#sheet").replaceChildren();
  app.sheetReturn?.focus?.({ preventScroll: true });
  navSync();
}

async function openStreams(m, vid, label) {
  if (roomGuest() && !sameMedia({ m, vid }, room.media)) { roomLocked(); return; }
  app.sheetReturn = document.activeElement;
  const sheet = $("#sheet");
  const body = h("div", { class: "sheet-body" }, h("div", { class: "spinner" }));
  const entry = libEntry(m.id);
  const resumeMs = entry?.state?.video_id === vid ? entry.state.timeOffset || 0 : 0;
  let resume = resumeMs > 0;
  const tools = h("div", { class: "sheet-tools" });
  const drawTools = () => {
    put(tools, );
    if (resumeMs > 0) {
      tools.append(
        h("button", { class: `pill focusable ${resume ? "on" : ""}`, onclick: () => { resume = true; drawTools(); } }, tr("src.resumeFrom", { time: fmtTime(resumeMs) })),
        h("button", { class: `pill focusable ${!resume ? "on" : ""}`, onclick: () => { resume = false; drawTools(); } }, tr("src.fromStart")));
    }
  };
  drawTools();
  const filterRow = h("div", { class: "sheet-tools sheet-filter" });
  const fmtRow = h("div", { class: "sheet-tools sheet-filter", hidden: true });
  put(sheet, h("div", { class: "sheet-head" }, h("h2", {}, tr("src.pick")), h("p", {}, label || m.name), tools, filterRow, fmtRow), body);
  sheet.hidden = false;
  $("#scrim").hidden = false;
  navSync();

  let slots = null;
  let names = [];
  let shown = 0;
  const painted = [];
  const facts = new Map();
  const noneMsg = h("div", { class: "empty", hidden: true }, tr("src.fmtNone"));
  const refocus = () => $(".stream-group:not([hidden]) .stream:not([hidden])", body)?.focus({ preventScroll: true });
  const applyFilter = () => {
    const w = fmtWant();
    const counts = new Map();
    for (const n of names) if (facts.has(n)) counts.set(n, facts.get(n).filter((x) => fmtMatch(x.f, w)).length);
    const found = names.filter((n) => counts.has(n));
    const cur = sourceFilter("srcfilter", found);
    const chip = (value, text) => h("button", { class: `pill focusable ${cur === value ? "on" : ""}`, onclick: () => {
      setPref("srcfilter", value);
      applyFilter();
      refocus();
    } }, text);
    put(filterRow, ...(found.length < 2 ? [] : [chip("", tr("common.all")), ...found.map((n) => chip(n, `${n} · ${counts.get(n)}`))]));
    put(fmtRow, ...fmtChips((cur ? [cur] : found).flatMap((n) => facts.get(n).map((x) => x.f)), () => { applyFilter(); refocus(); }, "pill focusable"));
    fmtRow.hidden = !fmtRow.childElementCount;
    slots?.forEach((slot, i) => {
      const list = facts.get(names[i]);
      for (const x of list || []) x.btn.hidden = !fmtMatch(x.f, w);
      slot.hidden = (!!cur && names[i] !== cur) || (!!list && !counts.get(names[i]));
    });
    noneMsg.hidden = !found.length || (cur ? counts.get(cur) > 0 : found.some((n) => counts.get(n) > 0));
  };
  const fill = (slot, g, i) => {
    const list = [];
    facts.set(names[i], list);
    put(slot, h("div", { class: "group-title" }, g.logo ? h("img", { src: g.logo, alt: "" }) : null, g.addon));
    for (const s of g.streams) {
      const q = quality(s);
      const firstLine = (s.name || g.addon).replace(/\n/g, " ");
      const sub = s.title || s.description || "";
      const metaBits = [q.size, q.seeds ? `${q.seeds} seed` : ""].filter(Boolean).join(" · ");
      const seen = srcTimeText(vid, s, g.addon);
      const base = metaBits || (s.infoHash ? "Torrent" : s.externalUrl ? tr("src.external") : "");
      const btn = h("button", { class: "stream focusable" },
        h("div", { class: "s-name" }, q.tags.map(([t, solid]) => h("span", { class: `badge ${solid ? "solid" : ""}` }, t)), firstLine),
        h("div", { class: "s-meta" }, base, seen ? h("span", { class: "s-seen" }, seen) : null),
        sub ? h("div", { class: "s-sub" }, sub) : null);
      btn.addEventListener("click", () => startPlayback(m, vid, label, s, resume ? resumeMs : 0, g.addon));
      list.push({ btn, f: streamFacts(s) });
      slot.append(btn);
    }
  };
  await watchStreams(m.type, vid, (e) => {
    if (sheet.hidden || !e.addons) return;
    if (e.error) { put(body, h("div", { class: "empty" }, e.error)); return; }
    if (!e.addons.length) { put(body, h("div", { class: "empty" }, tr("src.noAddons"))); return; }
    if (!slots) {
      slots = e.addons.map((a) => h("div", { class: "stream-group" },
        h("div", { class: "group-title" }, a.logo ? h("img", { src: a.logo, alt: "" }) : null, a.addon, h("span", { class: "group-wait" }, h("i", { class: "spinner tiny" }), tr("src.loading")))));
      names = e.addons.map((a) => a.addon);
      put(body, noneMsg, ...slots);
    }
    e.slots.forEach((g, i) => {
      if (g === undefined || painted[i]) return;
      painted[i] = true;
      if (!g) { slots[i].remove(); return; }
      fill(slots[i], g, i);
      shown++;
    });
    applyFilter();
    if (shown && !body.contains(document.activeElement)) refocus();
    if (e.done && !shown) put(body, h("div", { class: "empty" }, tr("src.none")));
  });
}

const LIST_TTL = 30 * 60e3;
const streamStore = new Map();
const STREAM_KEEP = 24;
const SUB_KEEP = 24;
const SUBINFO_KEEP = 300;
const META_KEEP = 400;
const trimMap = (map, max) => {
  for (const k of map.keys()) {
    if (map.size <= max) break;
    map.delete(k);
  }
  return map;
};
const touchMap = (map, key, value) => {
  map.delete(key);
  map.set(key, value);
  return value;
};
const addonSig = () => (app.addons || []).map((a) => a.transportUrl).join(" ");

let torrentsWarm = false;
function warmTorrents(g) {
  if (torrentsWarm || !TAURI || !g?.streams?.some((s) => s.infoHash)) return;
  torrentsWarm = true;
  call("torrent_warm").catch(() => {});
}

function streamLoad(kind, id) {
  const key = `${kind}|${id}`;
  const sig = addonSig();
  const have = streamStore.get(key);
  if (have && have.sig === sig && (!have.done || Date.now() - have.at < LIST_TTL)) return touchMap(streamStore, key, have);
  const e = { sig, at: Date.now(), addons: null, slots: [], done: false, error: "", subs: new Set() };
  touchMap(streamStore, key, e);
  trimMap(streamStore, STREAM_KEEP);
  const emit = () => e.subs.forEach((f) => f(e));
  e.job = (async () => {
    try { e.addons = await call("stream_addons", { kind, id }); }
    catch (err) { e.error = String(err); e.addons = []; }
    e.slots = new Array(e.addons.length).fill(undefined);
    emit();
    await Promise.all(e.addons.map((a, i) => call("streams_from", { url: a.url, kind, id })
      .then((g) => (g?.streams?.length ? g : null), () => null)
      .then((g) => { e.slots[i] = g; warmTorrents(g); emit(); })));
    e.done = true;
    e.at = Date.now();
    if (streamStore.get(key) === e && (e.error || !e.slots.some(Boolean))) streamStore.delete(key);
    emit();
    e.subs.clear();
  })();
  return e;
}

function watchStreams(kind, id, fn) {
  const e = streamLoad(kind, id);
  if (!e.done) e.subs.add(fn);
  fn(e);
  return e.job.then(() => e);
}

const loadedGroups = (e) => e.slots.filter(Boolean);

const pl = { session: 0, open: false, s: {}, tracks: [], subs: null, added: new Set(), menu: null, fs: false, drag: null, seekUntil: 0, seekTarget: 0, hideTimer: null, ctx: null, ui: null, returnFocus: null };

const LANG = { vi: "Tiếng Việt", vie: "Tiếng Việt", vn: "Tiếng Việt", en: "English", eng: "English", ja: "日本語", jpn: "日本語", ko: "한국어", kor: "한국어", zh: "中文", chi: "中文", zho: "中文", fr: "Français", fre: "Français", fra: "Français", es: "Español", spa: "Español", de: "Deutsch", ger: "Deutsch", deu: "Deutsch", it: "Italiano", ita: "Italiano", pt: "Português", por: "Português", pob: "Português (BR)", ru: "Русский", rus: "Русский", th: "ไทย", tha: "ไทย", id: "Bahasa Indonesia", ind: "Bahasa Indonesia", ar: "العربية", ara: "العربية" };
const langName = (code) => (code ? LANG[String(code).toLowerCase()] || String(code).toUpperCase() : "");
const LANG_RANK = ["vi", "vie", "vn", "en", "eng"];
const langRank = (code) => { const i = LANG_RANK.indexOf(String(code || "").toLowerCase()); return i < 0 ? 99 : i; };
const secs = (s) => fmtTime(Math.max(0, s || 0) * 1000);

function iconBtn(icon, title, onclick, cls = "") {
  return h("button", { class: `pl-btn ${cls}`, tabindex: "-1", title, "aria-label": title, html: ICON[icon], onclick: (e) => { e.stopPropagation(); onclick(e); } });
}

const THUMB_STEP = 5;
const THUMB_KEEP = 200;
const THUMB_GRID = 40;

function thumbWanted() {
  const c = pl.ctx;
  return !LG_TV && pl.thumbOk !== false && !!c && !!pl.s.loaded && pl.s.duration > 0 && !c.stream?.infoHash && !isTvCtx();
}

function thumbPaint(entry, stale = false) {
  const cv = pl.ui?.tipImg;
  if (!cv) return;
  cv.classList.toggle("stale", stale || !entry);
  if (!entry) return;
  if (cv.width !== entry.w || cv.height !== entry.h) { cv.width = entry.w; cv.height = entry.h; }
  cv.getContext("2d").drawImage(entry.bitmap, 0, 0, entry.w, entry.h);
  cv.hidden = false;
}

function thumbNote(text) {
  const el = pl.ui?.tipNote;
  if (!el) return;
  el.textContent = text || "";
  el.hidden = !text;
}

function thumbClose(key) {
  const near = Math.max(10, (pl.s.duration || 0) * 0.004);
  let best = null;
  let gap = Infinity;
  for (const [k, v] of pl.thumbCache) {
    const d = Math.abs(k - key);
    if (d < gap && d <= near) { gap = d; best = v; }
  }
  return best;
}

function thumbNearest(key) {
  const reach = Math.max(30, (pl.s.duration || 0) * 0.03);
  let best = null;
  let gap = Infinity;
  for (const [k, v] of pl.thumbCache) {
    const d = Math.abs(k - key);
    if (d < gap && d <= reach) { gap = d; best = v; }
  }
  return best;
}

const THUMB_PARALLEL = 3;

function thumbNext() {
  const busy = pl.thumbInflight || new Set();
  const free = (k) => !pl.thumbCache.has(k) && !pl.thumbFailed?.has(k) && !busy.has(k);
  if (pl.thumbWant != null && free(pl.thumbWant)) return pl.thumbWant;
  const d = pl.s.duration || 0;
  if (!pl.thumbWarm || !(d > 0) || Date.now() - pl.thumbWarm > 20000) return null;
  const step = d / (THUMB_GRID + 1);
  const from = pl.thumbWant ?? d / 2;
  const grid = Array.from({ length: THUMB_GRID }, (_, i) => Math.round(((i + 1) * step) / THUMB_STEP) * THUMB_STEP);
  grid.sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
  return grid.find(free) ?? null;
}

function thumbAt(sec) {
  if (pl.thumbFor !== pl.session) {
    pl.thumbFor = pl.session;
    pl.thumbCache = new Map();
    pl.thumbFailed = new Set();
    pl.thumbInflight = new Set();
    pl.thumbWant = null;
    if (pl.ui?.tipImg) pl.ui.tipImg.hidden = true;
    thumbNote("");
  }
  if (!thumbWanted()) return;
  const key = Math.max(0, Math.round(sec / THUMB_STEP) * THUMB_STEP);
  pl.thumbWant = key;
  pl.thumbWarm = Date.now();
  const exact = pl.thumbCache.get(key) || thumbClose(key);
  thumbPaint(exact || thumbNearest(key), !exact);
  if (pl.thumbCache.has(key)) return;
  clearTimeout(pl.thumbTimer);
  pl.thumbTimer = setTimeout(thumbRun, 60);
}

async function thumbBitmap(r) {
  if (r?.bitmap) return { bitmap: r.bitmap, w: r.w, h: r.h };
  if (!r?.data || !(r.w > 0) || !(r.h > 0)) return null;
  const raw = Uint8ClampedArray.from(atob(r.data), (c) => c.charCodeAt(0));
  return { bitmap: await createImageBitmap(new ImageData(raw, r.w, r.h)), w: r.w, h: r.h };
}

const thumbSpare = () => !pl.s.buffering && cachedAhead() >= Math.min(30, (pl.s.duration || 0) - (pl.s.time || 0) - 1);

function thumbRun() {
  if (!thumbWanted() || !thumbSpare()) return;
  pl.thumbInflight ||= new Set();
  while (pl.thumbInflight.size < THUMB_PARALLEL) {
    const key = thumbNext();
    if (key == null) return;
    thumbFetch(key);
  }
}

async function thumbFetch(key) {
  const session = pl.session;
  const inflight = pl.thumbInflight;
  inflight.add(key);
  try {
    const entry = await thumbBitmap(await call("player_thumb", { at: key }));
    if (session !== pl.session || !entry) return;
    pl.thumbCache.set(key, entry);
    if (pl.thumbCache.size > THUMB_KEEP) pl.thumbCache.delete(pl.thumbCache.keys().next().value);
    thumbNote("");
    const want = pl.thumbWant ?? key;
    const exact = pl.thumbCache.get(want) || thumbClose(want);
    thumbPaint(exact || thumbNearest(want), !exact);
  } catch (e) {
    if (/player_thumb|not found|unknown command/i.test(String(e))) pl.thumbOk = false;
    else if (session === pl.session && !/"busy"/.test(String(e))) { pl.thumbFailed?.add(key); thumbNote(errText(e)); }
  } finally {
    inflight.delete(key);
    if (session === pl.session && pl.thumbOk !== false) setTimeout(thumbRun, 0);
  }
}

function thumbWarmUp() {
  if (pl.thumbFor !== pl.session || !thumbWanted() || pl.thumbCache?.size || pl.thumbInflight?.size) return;
  thumbAt((pl.s.duration || 0) / 2);
}

function placeTip(f) {
  const ui = pl.ui;
  const w = ui.seek.getBoundingClientRect().width || 1;
  const half = (ui.tip.offsetWidth || 0) / 2;
  ui.tip.style.left = `${Math.min(w - half, Math.max(half, f * w))}px`;
}

function buildPlayer() {
  const ui = {};
  ui.bgImg = h("img", { alt: "", decoding: "async" });
  ui.bg = h("div", { class: "pl-loading-bg" }, ui.bgImg);
  ui.hit = h("div", { class: "pl-hit" });
  ui.title = h("b", { class: "pl-title" });
  ui.sub = h("span", { class: "pl-sub" });
  ui.spin = h("div", { class: "pl-spin" }, h("div", { class: "spinner" }), ui.bufText = h("span"));
  ui.flash = h("div", { class: "pl-flash" });
  const arrows = (cls) => h("span", { class: cls }, h("i"), h("i"), h("i"));
  ui.fast = h("div", { class: "pl-fast", "aria-hidden": "true" }, h("b", {}, "2×"), arrows("pl-arrows"));
  const ripple = (side) => h("div", { class: `pl-ripple ${side}`, "aria-hidden": "true" }, h("div", { class: "pl-ripple-in" }, arrows("pl-arrows"), h("b")));
  ui.ripple = { left: ripple("left"), right: ripple("right") };
  ui.buf = h("div", { class: "pl-buf" });
  ui.fill = h("div", { class: "pl-fill" });
  ui.knob = h("div", { class: "pl-knob" });
  ui.hover = h("div", { class: "pl-hover" });
  ui.tipImg = h("canvas", { class: "pl-tip-img", width: "192", height: "108", hidden: true });
  ui.tipText = h("span");
  ui.tipNote = h("small", { class: "pl-tip-note", hidden: true });
  ui.tip = h("div", { class: "pl-tip" }, ui.tipImg, ui.tipText, ui.tipNote);
  ui.seek = h("div", { class: "pl-seek" }, h("div", { class: "pl-track" }, ui.buf, ui.hover, ui.fill), ui.knob, ui.tip);
  ui.play = iconBtn("pause", tr("pl.pause"), togglePause, "big");
  ui.next = iconBtn("next", tr("pl.nextEp"), () => playNext(false));
  ui.time = h("span", { class: "pl-time" });
  ui.volBtn = iconBtn("vol", tr("pl.mute"), () => call("player_command", { args: ["cycle", "mute"] }).catch(() => {}));
  ui.vol = h("input", { type: "range", min: "0", max: "150", step: "1", value: "100", tabindex: "-1", class: "pl-vol" });
  ui.vol.addEventListener("input", () => setVolume(Number(ui.vol.value)));
  ui.vol.addEventListener("pointerdown", (e) => e.stopPropagation());
  ui.cc = iconBtn("cc", tr("pl.tracks"), () => toggleMenu("tracks"));
  ui.eps = iconBtn("list", tr("pl.episodes"), () => toggleMenu("episodes"));
  ui.src = iconBtn("source", tr("pl.sources"), () => toggleMenu("sources"));
  ui.room = iconBtn("people", tr("pl.together"), () => roomMenu(), "room-btn");
  ui.cast = iconBtn("cast", tr("cast.button"), () => castPick(), "cast-btn");
  ui.cast.hidden = true;
  ui.more = iconBtn("more", tr("pl.more"), () => toggleMenu("more"), "more-btn");
  ui.roomCount = h("span", { class: "room-count", hidden: true });
  ui.room.append(ui.roomCount);
  ui.nextUp = h("button", { class: "pl-nextup", tabindex: "-1", hidden: true, onclick: (e) => { e.stopPropagation(); playNext(false); } });
  ui.skip = h("button", { class: "pl-nextup pl-skip", tabindex: "-1", hidden: true, onclick: (e) => { e.stopPropagation(); skipNow(); } });
  ui.speedVal = h("span", {}, "1×");
  ui.speed = h("button", { class: "pl-btn pl-speed", tabindex: "-1", title: tr("pl.speed"), onclick: (e) => { e.stopPropagation(); toggleMenu("speed"); } }, ...(TOUCH ? [h("span", { html: ICON.speed }), h("span", { class: "pl-label" }, tr("pl.speed") + " (", ui.speedVal, ")")] : [ui.speedVal]));
  ui.fs = iconBtn("full", tr("pl.fullscreen"), toggleFullscreen);
  ui.mini = iconBtn("pip", tr("pl.mini"), () => setMini(!pl.mini), "mini-btn");
  ui.mini.hidden = true;
  ui.fs.hidden = LG_TV;
  ui.miniPlay = iconBtn("pause", tr("pl.pause"), togglePause, "big");
  ui.miniBar = h("div", { class: "pl-minibar" },
    h("div", { class: "pl-mini-top" }, iconBtn("full", tr("pl.miniBack"), () => setMini(false)), iconBtn("close", tr("common.close"), () => closePlayer())),
    ui.miniPlay);
  ui.miniBar.addEventListener("mousedown", (e) => { if (e.button === 0 && !e.target.closest("button")) call("window_drag").catch(() => {}); });
  ui.miniBar.addEventListener("dblclick", (e) => { e.stopPropagation(); if (!e.target.closest("button")) setMini(false); });
  ui.miniBar.addEventListener("click", (e) => e.stopPropagation());
  call("player_mini_state").then((st) => { pl.miniOk = !LG_TV && !!st?.ok; pl.miniAuto = pl.miniOk && !!st?.auto; ui.mini.hidden = !pl.miniOk || (pl.miniAuto && PHONE_APP && !TV_APP); ui.fitSig = ""; fitActions(); }).catch(() => {});
  if (MINI_CLASS === "pip") window.addEventListener("resize", () => { if (pl.miniOk) call("player_mini_state").then((st) => { if (!!st?.on !== !!pl.mini) applyMini(!!st?.on); }).catch(() => {}); });
  ui.menu = h("div", { class: "pl-menu", hidden: true });
  ui.menu.addEventListener("pointerdown", (e) => e.stopPropagation());
  ui.menu.addEventListener("click", (e) => e.stopPropagation());
  ui.stretch = iconBtn(FILL_ICON[nextFill()], tr(`pl.${nextFill()}`), () => setFill(nextFill(), true));
  ui.clock = h("span", { class: "pl-clock" });
  ui.batt = h("span", { class: "pl-batt", hidden: true });
  if (TOUCH) ui.lock = iconBtn("lock", tr("pl.lockScreen"), () => setLock(true));
  const top = h("div", { class: "pl-top" }, h("div", { class: "pl-lead" }, iconBtn("left", tr("pl.back"), () => closePlayer()), h("div", { class: "pl-titles" }, ui.title)), ui.sub, h("div", { class: "pl-status" }, ...(TOUCH ? [ui.mini, ui.more] : []), ui.clock, ui.batt));
  const back10 = iconBtn("back10", tr("pl.back10"), () => seekBy(-10));
  const fwd10 = iconBtn("fwd10", tr("pl.fwd10"), () => seekBy(10));
  ui.back10 = back10;
  ui.fwd10 = fwd10;
  const seekRow = h("div", { class: "pl-seekrow" }, ui.seek, ui.time);
  let center = null;
  let bottom;
  if (TOUCH) {
    for (const [btn, text] of [[ui.lock, tr("pl.lock")], [ui.eps, tr("ep.list")], [ui.cc, tr("set.subs")], [ui.next, tr("pl.next")]]) {
      btn.classList.add("act");
      btn.append(h("span", { class: "pl-label" }, text));
    }
    ui.speed.classList.add("act");
    ui.fillIcon = h("span", { html: ICON[FILL_ICON[nextFill()]] });
    ui.fillLabel = h("span", { class: "pl-label" }, tr(`pl.${nextFill()}Short`));
    ui.stretch.classList.add("act");
    put(ui.stretch, ui.fillIcon, ui.fillLabel);
    ui.unlock = h("button", { class: "pl-unlock", tabindex: "-1", onclick: (e) => { e.stopPropagation(); setLock(false); } }, h("span", { html: ICON.unlock }), h("span", {}, tr("pl.unlock")));
    ui.lockRoomCount = h("b", { class: "room-count", hidden: true });
    ui.lockRoom = h("button", { class: "pl-unlock pl-lockroom", tabindex: "-1", "aria-label": tr("nav.together"), onclick: (e) => { e.stopPropagation(); showUnlock(); roomMenu(); } }, h("span", { html: ICON.people }), h("span", {}, tr("nav.togetherShort")), ui.lockRoomCount);
    ui.lockbar = h("div", { class: "pl-lockbar" }, ui.lockRoom, ui.unlock);
    ui.play.classList.add("huge");
    center = h("div", { class: "pl-center" }, ui.play);
    ui.actions = h("div", { class: "pl-actions" }, ui.lock, ui.stretch, ui.eps, ui.cc, ui.next);
    bottom = h("div", { class: "pl-bottom" }, seekRow, ui.actions);
    window.addEventListener("resize", () => { ui.fitSig = ""; fitActions(); });
  } else {
    bottom = h("div", { class: "pl-bottom" },
      seekRow,
      h("div", { class: "pl-row" },
        h("div", { class: "pl-group" }, ui.play, back10, fwd10, ui.next, h("div", { class: "pl-volwrap" }, ui.volBtn, ui.vol)),
        h("div", { class: "pl-group" }, ui.cast, ui.room, ui.stretch, ui.eps, ui.src, ui.cc, ui.speed, ui.mini, ui.fs)));
  }
  for (const el of [bottom, center].filter(Boolean)) {
    el.addEventListener("click", (e) => e.stopPropagation());
    el.addEventListener("dblclick", (e) => e.stopPropagation());
  }
  ui.dim = h("div", { class: "pl-dim" });
  ui.levelIcon = h("span", { class: "pl-level-icon" });
  ui.levelFill = h("i");
  ui.levelText = h("b");
  ui.level = h("div", { class: "pl-level", hidden: true }, ui.levelIcon, h("div", { class: "pl-level-bar" }, ui.levelFill), ui.levelText);
  ui.root = h("div", { id: "player", class: TOUCH ? "touch" : "", hidden: true }, ui.bg, ui.dim, ui.hit, ui.ripple.left, ui.ripple.right, ui.level, h("div", { class: "pl-shade" }), ui.spin, ui.flash, ui.fast, top, ...(center ? [center] : []), bottom, ui.nextUp, ui.skip, ui.menu, ...(ui.lockbar ? [ui.lockbar] : []), ui.miniBar);
  let lastTap = 0;
  let tapTimer = null;
  let swipe = null;
  let swipedAt = 0;
  const swipeTip = () => {
    const d = pl.s.duration || 0;
    const delta = (pl.drag - swipe.from) * d;
    ui.tipText.textContent = `${secs(pl.drag * d)} · ${delta < 0 ? "−" : "+"}${secs(Math.abs(delta))}`;
    thumbAt(pl.drag * d);
    placeTip(pl.drag);
  };
  let pinch = null;
  let tapSeek = null;
  let fast = null;
  let holdAt = null;
  let holdTimer = null;
  const endTapSeek = () => {
    if (tapSeek) clearTimeout(tapSeek.timer);
    tapSeek = null;
    ui.ripple.left.classList.remove("on");
    ui.ripple.right.classList.remove("on");
  };
  const stepSeek = (dir, e) => {
    if (!pl.s.loaded || roomLocked()) return;
    if (tapSeek && tapSeek.dir !== dir) endTapSeek();
    if (!tapSeek) tapSeek = { dir, total: 0, timer: null };
    tapSeek.total += 10;
    tapSeek.last = Date.now();
    clearTimeout(tapSeek.timer);
    tapSeek.timer = setTimeout(endTapSeek, 750);
    seekTo(curTime() + dir * 10);
    const r = dir < 0 ? ui.ripple.left : ui.ripple.right;
    $("b", r).textContent = tr("pl.seekSecs", { n: `${dir < 0 ? "−" : "+"}${tapSeek.total}` });
    r.classList.add("on");
    const box = r.getBoundingClientRect();
    const wave = h("span", { class: "pl-wave" });
    wave.style.left = `${e.clientX - box.left}px`;
    wave.style.top = `${e.clientY - box.top}px`;
    wave.addEventListener("animationend", () => wave.remove());
    r.append(wave);
  };
  const cancelHold = () => { clearTimeout(holdTimer); holdTimer = null; };
  const holdStart = () => {
    holdTimer = null;
    if (!pl.open || !pl.s.loaded || pl.s.paused || pl.locked || pl.menu || pinch || swipe?.on || swipe?.level || !holdAt) return;
    swipe = null;
    clearTimeout(tapTimer);
    lastTap = 0;
    endTapSeek();
    try { ui.hit.setPointerCapture(holdAt.id); } catch (err) {}
    if (roomLocked()) { fast = { denied: true }; return; }
    fast = { prev: pl.s.speed || 1, session: pl.session };
    pl.s.speed = 2;
    setProp("speed", 2);
    ui.fast.classList.add("on");
    paintState();
  };
  const holdEnd = (e) => {
    if (holdAt && e && e.pointerId !== holdAt.id) return;
    cancelHold();
    holdAt = null;
    if (!fast) return;
    const was = fast;
    fast = null;
    swipedAt = Date.now();
    ui.fast.classList.remove("on");
    if (was.denied || !pl.open || pl.session !== was.session) return;
    pl.s.speed = was.prev;
    setProp("speed", was.prev);
    paintState();
  };
  pl.resetGestures = () => { endTapSeek(); cancelHold(); holdAt = null; fast = null; ui.fast.classList.remove("on"); };
  const span = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  ui.hit.addEventListener("contextmenu", (e) => e.preventDefault());
  ui.hit.addEventListener("touchstart", (e) => { if (e.touches.length === 2 && !pl.locked) { cancelHold(); pinch = { from: span(e.touches), ratio: 1 }; swipe = null; } }, { passive: true });
  ui.hit.addEventListener("touchmove", (e) => { if (pinch && e.touches.length === 2) { pinch.ratio = span(e.touches) / pinch.from; e.preventDefault(); } }, { passive: false });
  ui.hit.addEventListener("touchend", (e) => {
    if (!pinch || e.touches.length) return;
    const r = pinch.ratio;
    pinch = null;
    swipedAt = Date.now();
    if (r > 1.15 && fillMode === "fit") setFill("fill", true);
    else if (r < 0.87 && fillMode !== "fit") setFill("fit", true);
  });
  ui.hit.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || pinch || pl.menu) return;
    cancelHold();
    if (e.isPrimary && !fast && !pl.locked && pl.s.loaded && !pl.s.paused) {
      holdAt = { id: e.pointerId, x: e.clientX, y: e.clientY };
      holdTimer = setTimeout(holdStart, 450);
    }
    const seekable = !pl.locked && !!pl.s.loaded && pl.s.duration > 0 && !isTvCtx();
    const edge = e.clientX < 24 || e.clientX > window.innerWidth - 24 || e.clientY < 48 || e.clientY > window.innerHeight - 48;
    const side = e.clientX < window.innerWidth / 2 ? "light" : "vol";
    const vertical = TOUCH && !edge && !(side === "vol" && !TAURI && /iPhone|iPad|iPod/i.test(navigator.userAgent));
    if (!seekable && !vertical) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, from: seekable ? curTime() / pl.s.duration : 0, on: false, seekable, vertical, side };
  });
  ui.hit.addEventListener("pointermove", (e) => {
    if (holdAt && e.pointerId === holdAt.id) {
      if (fast) return;
      if (holdTimer && Math.hypot(e.clientX - holdAt.x, e.clientY - holdAt.y) > 12) cancelHold();
    }
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    if (swipe.level) {
      const span = Math.max(200, ui.root.clientHeight * 0.7);
      const delta = (swipe.y - e.clientY) / span;
      if (swipe.side === "vol") setVolume(Math.round(swipe.base + delta * 100));
      else setBrightness(Math.min(1, Math.max(0, swipe.base + delta)));
      showLevel(swipe.side);
      return;
    }
    if (!swipe.on) {
      const dy = e.clientY - swipe.y;
      if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
        if (!swipe.vertical) { swipe = null; return; }
        swipe.level = true;
        swipe.y = e.clientY;
        swipe.base = swipe.side === "vol" ? (pl.s.mute ? 0 : pl.s.volume ?? 100) : bright.level ?? 1;
        try { ui.hit.setPointerCapture(e.pointerId); } catch (err) {}
        showLevel(swipe.side);
        return;
      }
      if (!swipe.seekable) return;
      if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      swipe.on = true;
      swipe.x = e.clientX;
      try { ui.hit.setPointerCapture(e.pointerId); } catch (err) {}
      ui.seek.classList.add("dragging");
      pl.drag = swipe.from;
      wake();
      return;
    }
    const width = ui.seek.getBoundingClientRect().width || window.innerWidth;
    pl.drag = Math.min(1, Math.max(0, swipe.from + dx / width));
    swipeTip();
    paintTime();
  });
  const endSwipe = (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    if (swipe.level) { swipe = null; swipedAt = Date.now(); hideLevel(); return; }
    const done = swipe.on;
    swipe = null;
    if (!done) return;
    swipedAt = Date.now();
    const target = pl.drag * (pl.s.duration || 0);
    pl.drag = null;
    ui.seek.classList.remove("dragging");
    if (e.type === "pointerup") seekTo(target);
    paintTime();
    wake();
  };
  ui.hit.addEventListener("pointerup", (e) => { holdEnd(e); endSwipe(e); });
  ui.hit.addEventListener("pointercancel", (e) => { holdEnd(e); endSwipe(e); });
  ui.hit.addEventListener("lostpointercapture", (e) => { if (fast) holdEnd(e); });
  ui.hit.addEventListener("click", (e) => {
    if (Date.now() - swipedAt < 400) return;
    if (pl.locked) { showUnlock(); return; }
    if (pl.menu) { toggleMenu(null); return; }
    if (!TOUCH) { togglePause(); return; }
    const now = Date.now();
    const x = e.clientX / window.innerWidth;
    const dir = x < 0.35 ? -1 : x > 0.65 ? 1 : 0;
    if (dir && tapSeek && tapSeek.dir === dir && now - tapSeek.last < 750) {
      clearTimeout(tapTimer);
      lastTap = 0;
      stepSeek(dir, e);
      return;
    }
    if (now - lastTap < 300) {
      clearTimeout(tapTimer);
      lastTap = 0;
      if (dir) stepSeek(dir, e);
      else togglePause();
      return;
    }
    lastTap = now;
    const hidden = ui.root.classList.contains("idle");
    tapTimer = setTimeout(() => {
      if (hidden) wake();
      else { clearTimeout(pl.hideTimer); ui.root.classList.add("idle"); }
    }, 280);
  });
  ui.hit.addEventListener("dblclick", () => { if (!TOUCH) toggleFullscreen(); });
  ui.root.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") wake(); });
  ui.root.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse" || !pl.open || pl.menu || pl.drag != null) return;
    clearTimeout(pl.hideTimer);
    ui.root.classList.add("idle");
  });
  ui.root.addEventListener("wheel", (e) => { if (!e.target.closest(".pl-menu")) setVolume(Math.round((pl.s.volume ?? 100) - Math.sign(e.deltaY) * 5)); }, { passive: true });
  const frac = (e) => { const r = ui.seek.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  ui.seek.addEventListener("pointerenter", () => { if (pl.thumbFor !== pl.session) thumbAt(curTime()); else thumbWarmUp(); });
  ui.seek.addEventListener("pointermove", (e) => {
    const f = frac(e);
    const d = pl.s.duration || 0;
    ui.tipText.textContent = secs(f * d);
    thumbAt(f * d);
    placeTip(f);
    ui.hover.style.width = `${f * 100}%`;
    if (pl.drag != null) { pl.drag = f; paintTime(); }
  });
  ui.seek.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !(pl.s.duration > 0) || isTvCtx()) return;
    e.stopPropagation();
    ui.seek.setPointerCapture(e.pointerId);
    ui.seek.classList.add("dragging");
    pl.drag = frac(e);
    paintTime();
  });
  const release = (e) => {
    if (pl.drag == null) return;
    const target = pl.drag * (pl.s.duration || 0);
    pl.drag = null;
    ui.seek.classList.remove("dragging");
    if (e.type === "pointerup") seekTo(target);
    paintTime();
  };
  ui.seek.addEventListener("pointerup", release);
  ui.seek.addEventListener("pointercancel", release);
  document.body.append(ui.root);
  pl.ui = ui;
}

function wake() {
  if (!pl.open) return;
  if (pl.locked) { showUnlock(); return; }
  pl.ui.root.classList.remove("idle");
  clearTimeout(pl.hideTimer);
  pl.hideTimer = setTimeout(() => {
    if (pl.open && !pl.s.paused && !pl.menu && pl.drag == null && (TOUCH || !pl.ui.root.querySelector(".pl-bottom:hover, .pl-top:hover"))) { if (TV_APP) plFocus()?.blur(); pl.ui.root.classList.add("idle"); }
    else wake();
  }, 3000);
}

function flash(icon) {
  const f = pl.ui.flash;
  f.innerHTML = ICON[icon];
  f.classList.remove("on");
  void f.offsetWidth;
  f.classList.add("on");
}

const SUB_BASE = 20;
const SUB_DEFAULT = { scale: 1, height: SUB_BASE, color: "#FFFFFF", box: false, font: "Segoe UI Semibold", bold: false, italic: false, outline: 2.4, shadow: 1 };
const SUB_FONTS = [["Segoe UI Semibold", "Segoe"], ["Arial", "Arial"], ["Tahoma", "Tahoma"], ["Verdana", "Verdana"], ["Calibri", "Calibri"], ["Times New Roman", "Times"], ["Georgia", "Georgia"]];
const SUB_COLORS = [["#FFFFFF", "sub.white"], ["#FFE14D", "sub.yellow"], ["#7FE3FF", "sub.cyan"]];
const subPrefs = { ...SUB_DEFAULT };
const SUB_RAISED = SUB_BASE + 7;
const RAISED_SOURCES = new Set(["WeTV"]);
function raisedSub() {
  const url = currentSubUrl();
  const s = url && Array.isArray(pl.subs) && pl.subs.find((x) => x.url === url);
  return !!s && RAISED_SOURCES.has(subSource(s));
}
const subHeight = () => (pl.open && raisedSub() ? Number(pref("subhigh", SUB_RAISED)) : subPrefs.height);
function followSubHeight() {
  const raised = raisedSub();
  if (raised === !!pl.subRaised) return;
  pl.subRaised = raised;
  applySubStyle(["height"]);
}
const subPlacement = (v) => (v <= SUB_BASE ? { pos: 100, margin: Math.round((v / SUB_BASE) * 60) } : { pos: 100 - (v - SUB_BASE), margin: 60 });
const saveSubPrefs = () => setPref("sub", { ...subPrefs });
const quietSet = (name, value) => call("player_set", { name, value: String(value) }).then(() => true, () => false);

let unlockTimer = null;
function showUnlock() {
  if (!pl.ui?.unlock) return;
  pl.ui.root.classList.add("unlock-shown");
  clearTimeout(unlockTimer);
  unlockTimer = setTimeout(() => pl.ui.root.classList.remove("unlock-shown"), 3000);
}
function setLock(on) {
  pl.locked = on;
  if (!pl.ui) return;
  pl.ui.root.classList.toggle("locked", on);
  pl.ui.root.classList.remove("unlock-shown");
  clearTimeout(unlockTimer);
  if (on) {
    if (pl.menu) toggleMenu(null);
    clearTimeout(pl.hideTimer);
    pl.ui.root.classList.add("idle");
    showUnlock();
  } else wake();
}

const FILL_MODES = LG_TV ? ["fit", "zoom"] : ["fit", "zoom", "fill"];
const FILL_ICON = { fit: "fit", zoom: "crop", fill: "fill" };
const savedFill = () => {
  const m = pref("fillmode", null);
  return FILL_MODES.includes(m) ? m : pref("fill", TOUCH) ? FILL_MODES[FILL_MODES.length - 1] : "fit";
};
const nextFill = () => FILL_MODES[(FILL_MODES.indexOf(fillMode) + 1) % FILL_MODES.length];
let fillMode = TOUCH ? "fill" : "fit";
function setFill(mode, announce) {
  fillMode = FILL_MODES.includes(mode) ? mode : "fit";
  setPref("fillmode", fillMode);
  setPref("fill", fillMode === "fill");
  const applied = pl.open ? applyFill(fillMode, announce) : Promise.resolve(null);
  if (pl.ui) {
    const next = nextFill();
    pl.ui.stretch.title = tr(`pl.${next}`);
    if (pl.ui.fillIcon) { pl.ui.fillIcon.innerHTML = ICON[FILL_ICON[next]]; pl.ui.fillLabel.textContent = tr(`pl.${next}Short`); }
    else pl.ui.stretch.innerHTML = ICON[FILL_ICON[next]];
  }
  if (!announce) return;
  const label = tr(`pl.${fillMode}Toast`);
  if (!TAURI || !TOUCH || ANDROID) { toast(label); return; }
  applied.then((d) => toast(d ? `${label} · ${fillReport(d)}` : label));
}
const applyFill = (mode, animate) => call("player_fill", { mode, on: mode === "fill", animate: !!animate }).catch(() => null);
function fillReport(d) {
  const m = d.mpv || {};
  const l = d.layer || {};
  const n = (v) => Math.round(Number(v) || 0);
  return `mpv ${n(m.w)}×${n(m.h)} lề ${n(m.ml)}/${n(m.mr)}/${n(m.mt)}/${n(m.mb)} video ${n(m.dw)}×${n(m.dh)} · lớp ${n(l.width)}×${n(l.height)} vẽ ${n(l.drawableWidth)}×${n(l.drawableHeight)} ${l.gravity || ""}`;
}

const pad2 = (n) => String(n).padStart(2, "0");
let battTimer = null;
async function paintStatus() {
  if (!pl.ui || !pl.open) return;
  const now = new Date();
  pl.ui.clock.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  let b = null;
  try {
    if (TAURI) b = await call("device_battery");
    if (!b && navigator.getBattery) {
      const nb = await navigator.getBattery();
      if (nb.level < 1 || !nb.charging || Number.isFinite(nb.dischargingTime)) b = { level: nb.level, charging: nb.charging };
    }
  } catch (e) {}
  const el = pl.ui.batt;
  if (!b || typeof b.level !== "number") { el.hidden = true; return; }
  const pct = Math.round(Math.min(1, Math.max(0, b.level)) * 100);
  el.hidden = false;
  el.classList.toggle("low", pct <= 20 && !b.charging);
  put(el, h("span", {}, `${pct}%`), h("i", { class: "pl-cell" }, h("b", { style: `width:${pct}%` }), b.charging ? h("em", { html: '<svg viewBox="0 0 10 14"><path d="M6 0 0 8h4l-1 6 6-8H5z" fill="currentColor"/></svg>' }) : null));
}
function startStatus() {
  clearInterval(battTimer);
  paintStatus();
  battTimer = setInterval(() => { if (pl.open) paintStatus(); else clearInterval(battTimer); }, 15000);
}

const LEGACY_PREFS = [["sub", "wistv.sub", "json"], ["fill", "wistv.fill", "flag"], ["sublang", "wistv.sublang", "text"], ["subpick", "wistv.subpick", "json"], ["discover", "wistv.discover", "json"], ["searches", "wistv.searches", "json"]];
let prefs = {};
let prefsPush = null;
const prefsKey = () => `wistv.prefs:${app.user?._id || app.user?.email || "guest"}:${app.user ? app.profiles.active : "main"}`;
const pref = (k, fallback) => (prefs[k] === undefined || prefs[k] === null ? fallback : prefs[k]);

function legacyPrefs() {
  const out = {};
  for (const [name, key, kind] of LEGACY_PREFS) {
    try {
      const v = localStorage.getItem(key);
      if (v == null) continue;
      out[name] = kind === "json" ? JSON.parse(v) : kind === "flag" ? v === "1" : v;
    } catch (e) {}
  }
  if (Object.keys(out).length) out._at = 1;
  return out;
}

function storePrefsLocal() {
  try { localStorage.setItem(prefsKey(), JSON.stringify(prefs)); } catch (e) {}
}

function setPref(k, v) {
  prefs = { ...prefs, [k]: v, _at: Date.now() };
  storePrefsLocal();
  if (!app.user) return;
  clearTimeout(prefsPush?.timer);
  const job = { profile: app.profiles.active, prefs };
  job.timer = setTimeout(() => flushPrefs(), 1500);
  prefsPush = job;
}

async function flushPrefs() {
  const job = prefsPush;
  if (!job) return;
  clearTimeout(job.timer);
  prefsPush = null;
  try { await call("prefs_set", { prefs: job.prefs, profile: job.profile }); } catch (e) {}
}

function loadPrefs() {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(prefsKey())); } catch (e) {}
  const mainish = !app.user || app.profiles.active === "main";
  prefs = local && typeof local === "object" ? local : mainish ? legacyPrefs() : {};
  applyPrefs();
}

async function syncPrefs() {
  loadPrefs();
  if (!app.user) return;
  const profile = app.profiles.active;
  let remote = null;
  try { remote = await call("prefs_get"); } catch (e) { return; }
  if (profile !== app.profiles.active) return;
  const mine = prefs._at || 0;
  const theirs = remote && typeof remote === "object" ? remote._at || 0 : -1;
  if (theirs > mine) {
    prefs = remote;
    storePrefsLocal();
    applyPrefs();
  } else if (mine > theirs && mine > 0) {
    prefsPush = { profile, prefs };
    flushPrefs();
  }
}

function applyPrefs() {
  const saved = pref("sub", {});
  const sub = saved && typeof saved === "object" ? { ...saved } : {};
  if (sub.height == null && sub.pos != null) sub.height = SUB_BASE + (100 - sub.pos);
  delete sub.pos;
  for (const k of Object.keys(subPrefs)) delete subPrefs[k];
  Object.assign(subPrefs, SUB_DEFAULT, sub);
  fillMode = savedFill();
  subLang = String(pref("sublang", "vi"));
  const lang = pref("lang", null);
  if (lang && setLang(lang)) langChanged();
}

function chooseLang(code) {
  setPref("lang", code);
  if (setLang(code)) langChanged();
}

function langChanged() {
  if (pl.ui && !pl.open) {
    pl.ui.root.remove();
    pl.ui = null;
    buildPlayer();
  }
  paintAvatar();
  if (app.stack.length) render();
}

const SUB_LANGS = [["", null], ["vi", "Tiếng Việt"], ["en", "English"], ["zh", "中文"], ["ko", "한국어"], ["ja", "日本語"]];
const sameLang = (a, b) => !!a && !!b && langName(a) === langName(b);
let subLang = "vi";
const setSubLang = (v) => { subLang = v; setPref("sublang", v); };
const subPicks = () => { const v = pref("subpick", {}); return v && typeof v === "object" ? { ...v } : {}; };
const rememberSub = (choice) => keepSub(pl.ctx?.m?.id, choice);
function keepSub(id, choice) {
  if (!id) return;
  const all = subPicks();
  delete all[id];
  all[id] = { ...choice, at: Date.now() };
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k];
  setPref("subpick", all);
}

const subStore = new Map();

function subsLoad(kind, id) {
  const key = `${kind}|${id}`;
  const sig = addonSig();
  const have = subStore.get(key);
  if (have && have.sig === sig && Date.now() - have.at < LIST_TTL) return have.job;
  const e = { sig, at: Date.now() };
  const drop = () => { if (subStore.get(key) === e) subStore.delete(key); };
  e.job = call("subtitles", { kind, id }).then((list) => { e.at = Date.now(); if (!list.length) drop(); return list; }, (err) => { drop(); throw err; });
  touchMap(subStore, key, e);
  trimMap(subStore, SUB_KEEP);
  return e.job;
}

function loadAddonSubs() {
  if (pl.subs !== null && pl.subs !== "loading") return Promise.resolve(pl.subs);
  if (pl.subsJob) return pl.subsJob;
  if (!pl.ctx?.m?.type || String(pl.ctx.vid).startsWith("local:")) { pl.subs = []; return Promise.resolve(pl.subs); }
  pl.subs = "loading";
  const session = pl.session;
  pl.subsJob = subsLoad(pl.ctx.m.type, pl.ctx.vid)
    .then((list) => { if (pl.session === session) { pl.subs = list; pl.subsJob = null; if (pl.menu === "tracks") renderMenu(); } return list; })
    .catch(() => { if (pl.session === session) { pl.subs = []; pl.subsJob = null; } return []; });
  return pl.subsJob;
}

function addAddonSub(s, quiet) {
  pl.added.add(s.url);
  const who = subCredit(s.url) || subLabel(s) || releaseSummary(s) || s.addon;
  const title = [langName(s.lang), who].filter(Boolean).join(" · ");
  const args = ["sub-add", s.url, "select", [...title].length > 90 ? [...title].slice(0, 89).join("") + "…" : title, s.lang || ""];
  return quiet ? call("player_command", { args }).catch(() => {}) : cmd(...args);
}

async function autoSub(session) {
  const done = () => releaseSubHold(session);
  if (roomGuest() && room.tracks?.sub && room.tracks.vid === pl.ctx?.vid) return done();
  const pick = subPicks()[pl.ctx?.m?.id];
  const want = pick || (subLang ? { lang: subLang } : null);
  if (!want || pl.session !== session) return done();
  if (want.off) { quietSet("sid", "no"); return done(); }
  const tracks = pl.tracks.filter((t) => t.type === "sub" && !t.external);
  const inFile = tracks.find((t) => sameLang(t.lang, want.lang) && (!want.title || t.title === want.title)) || tracks.find((t) => sameLang(t.lang, want.lang));
  if (inFile && !want.url) { quietSet("sid", inFile.id); return done(); }
  const list = await loadAddonSubs();
  if (pl.session !== session || !Array.isArray(list)) return done();
  const fromAddon = (want.url && list.find((s) => s.url === want.url)) || addonSubList().find((s) => sameLang(s.lang, want.lang)) || list.find((s) => sameLang(s.lang, want.lang));
  if (fromAddon) {
    if (!pl.added.has(fromAddon.url)) addAddonSub(fromAddon, true);
    syncDelayFor(fromAddon.url);
    setTimeout(() => autoSubSync(session), 1500);
    return;
  }
  if (inFile) quietSet("sid", inFile.id);
  done();
}

async function applySubStyle(keys) {
  const all = !keys;
  if (all) quietSet("sub-ass-override", "force");
  if (all || keys.includes("scale")) quietSet("sub-scale", subPrefs.scale.toFixed(2));
  if (all || keys.includes("height")) {
    const p = subPlacement(subHeight());
    quietSet("sub-margin-y", p.margin);
    quietSet("sub-pos", p.pos);
  }
  if (all || keys.includes("color")) quietSet("sub-color", subPrefs.color);
  if (all || keys.includes("font")) quietSet("sub-font", subPrefs.font);
  if (all || keys.includes("bold")) quietSet("sub-bold", subPrefs.bold ? "yes" : "no");
  if (all || keys.includes("italic")) quietSet("sub-italic", subPrefs.italic ? "yes" : "no");
  if (all || keys.includes("outline")) {
    if (!(await quietSet("sub-outline-size", subPrefs.outline.toFixed(1)))) quietSet("sub-border-size", subPrefs.outline.toFixed(1));
  }
  if (all || keys.includes("shadow")) quietSet("sub-shadow-offset", subPrefs.shadow.toFixed(1));
  if (all || keys.includes("box")) {
    const edge = subPrefs.box ? "#B4000000" : "#FF000000";
    if (subPrefs.box) {
      if (!(await quietSet("sub-border-style", "background-box"))) await quietSet("sub-border-style", "opaque-box");
      quietSet("sub-back-color", "#B4000000");
    } else if (!all) {
      await quietSet("sub-border-style", "outline-and-shadow");
      quietSet("sub-back-color", "#00000000");
    }
    if (subPrefs.box || !all) {
      quietSet("sub-outline-color", edge);
      quietSet("sub-border-color", edge);
    }
  }
}

const subPosText = (v) => (v === 0 ? tr("sub.bottom") : v === SUB_BASE ? tr("common.default") : v < SUB_BASE ? tr("sub.lower", { n: SUB_BASE - v }) : tr("sub.higher", { n: v - SUB_BASE }));

function subSlider(label, min, max, step, value, show, onChange, page = false) {
  const out = h("b", {}, show(value));
  const input = h("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(value), tabindex: page ? null : "-1", class: `pl-range${page ? " focusable" : ""}`, "aria-label": label });
  const paint = () => input.style.setProperty("--v", `${((Number(input.value) - min) / (max - min)) * 100}%`);
  paint();
  input.addEventListener("input", () => { const v = Number(input.value); out.textContent = show(v); paint(); onChange(v); });
  if (!page && !TV_APP) input.addEventListener("change", () => input.blur());
  return h("div", { class: "pl-slider" }, h("div", { class: "pl-slider-head" }, h("span", {}, label), out), input);
}

function subStylePanel({ page = false, redraw = renderMenu, changed = () => {} } = {}) {
  const tab = page ? null : "-1";
  const mini = (on, extra = {}) => ({ class: `pl-mini${on ? " on" : ""}${page ? " focusable" : ""}`, tabindex: tab, "aria-pressed": on ? "true" : "false", ...extra });
  const pick = (label, on, fn) => h("button", mini(on, { onclick: fn }), label);
  const set = (key, value) => { subPrefs[key] = value; saveSubPrefs(); applySubStyle([key]); redraw(); };
  const slide = (key, fn) => (v) => { fn(v); saveSubPrefs(); applySubStyle([key]); changed(); };
  return h("div", { class: `pl-substyle${page ? " page" : ""}` },
    page ? null : h("h4", {}, tr("sub.style")),
    subSlider(tr("sub.size"), 50, 250, 5, Math.round(subPrefs.scale * 100), (v) => `${v}%`, slide("scale", (v) => { subPrefs.scale = v / 100; }), page),
    page || !raisedSub()
      ? subSlider(tr("sub.pos"), 0, 100, 1, Math.round(subPrefs.height), subPosText, slide("height", (v) => { subPrefs.height = v; }), page)
      : subSlider(tr("sub.posRaised"), 0, 100, 1, Math.round(subHeight()), subPosText, (v) => { setPref("subhigh", v); applySubStyle(["height"]); changed(); }),
    h("div", { class: "pl-choice wrap" }, h("span", {}, tr("sub.family")),
      SUB_FONTS.map(([font, label]) => h("button", mini(subPrefs.font === font, { style: `font-family:'${font}'`, onclick: () => set("font", font) }), label))),
    h("div", { class: "pl-choice" }, h("span", {}, tr("sub.font")),
      pick(tr("sub.regular"), !subPrefs.bold && !subPrefs.italic, () => { subPrefs.italic = false; applySubStyle(["italic"]); set("bold", false); }),
      h("button", mini(subPrefs.bold, { style: "font-weight:800", onclick: () => set("bold", !subPrefs.bold) }), tr("sub.bold")),
      h("button", mini(subPrefs.italic, { style: "font-style:italic", onclick: () => set("italic", !subPrefs.italic) }), tr("sub.italic"))),
    h("div", { class: "pl-choice" }, h("span", {}, tr("sub.color")),
      SUB_COLORS.map(([c, label]) => pick(tr(label), subPrefs.color === c, () => set("color", c)))),
    h("div", { class: "pl-choice" }, h("span", {}, tr("sub.bg")),
      pick(tr("sub.outlineOpt"), !subPrefs.box, () => set("box", false)),
      pick(tr("sub.box"), subPrefs.box, () => set("box", true))),
    subSlider(tr("sub.outline"), 0, 6, 0.2, subPrefs.outline, (v) => (v === 0 ? tr("sub.noOutline") : v.toFixed(1)), slide("outline", (v) => { subPrefs.outline = v; }), page),
    subSlider(tr("sub.shadow"), 0, 4, 0.5, subPrefs.shadow, (v) => (v === 0 ? tr("sub.noShadow") : v.toFixed(1)), slide("shadow", (v) => { subPrefs.shadow = v; }), page),
    h("div", { class: "pl-choice" },
      h("button", mini(false, { onclick: () => { Object.assign(subPrefs, SUB_DEFAULT); saveSubPrefs(); setPref("subhigh", null); applySubStyle(); applySubStyle(["box"]); redraw(); } }), tr("common.reset"))),
    page ? null : h("p", { class: "pl-none" }, tr("sub.styleHint")));
}

function subPreview() {
  const text = h("div", { class: "sp-text" }, h("span", {}, tr("sub.sample1")), h("span", {}, tr("sub.sample2")));
  const box = h("div", { class: "sub-preview", role: "img", "aria-label": tr("set.subPreview") }, h("div", { class: "sp-moon" }), h("div", { class: "sp-hills" }), text);
  const paint = () => {
    const u = (box.clientHeight || 300) / 720;
    const p = subPlacement(subPrefs.height);
    const e = text.style;
    e.fontSize = `${44 * subPrefs.scale * u}px`;
    e.bottom = `calc(${100 - Math.min(100, p.pos)}% + ${p.margin * u}px)`;
    e.color = subPrefs.color;
    e.fontFamily = `'${subPrefs.font}', 'Segoe UI', system-ui, sans-serif`;
    e.fontWeight = subPrefs.bold ? "800" : subPrefs.font.includes("Semibold") ? "600" : "400";
    e.fontStyle = subPrefs.italic ? "italic" : "normal";
    e.setProperty("--stroke", `${subPrefs.box ? 0 : subPrefs.outline * u * 2}px`);
    const sh = subPrefs.shadow * u;
    e.textShadow = subPrefs.shadow > 0 ? `${sh}px ${sh}px ${sh}px rgba(0,0,0,0.85)` : "none";
    text.classList.toggle("box", !!subPrefs.box);
  };
  const ro = new ResizeObserver(() => (box.isConnected ? paint() : ro.disconnect()));
  ro.observe(box);
  paint();
  return { box, paint };
}

const cmd = (...args) => call("player_command", { args: args.map(String) }).catch((e) => toast(e, true));
const setProp = (name, value) => call("player_set", { name, value: String(value) }).catch((e) => toast(e, true));

const surroundOn = () => !!pref("surround", TV_APP);

function applyAudioLayout() {
  if (!TAURI || !pl.open) return;
  call("player_set", { name: "audio-channels", value: surroundOn() ? "auto-safe" : "stereo" }).catch(() => {});
}

const UPSCALE_MODES = ["off", "fast", "best"];
const upscaleMode = () => { const m = pref("upscale", "off"); return UPSCALE_MODES.includes(m) ? m : "off"; };

const is4K = (stream) => !!stream && (quality(stream).tags.some(([t]) => t === "4K") || /2160p|\b4k\b|uhd/i.test(stream.behaviorHints?.filename || ""));

function applyUpscale() {
  if (!TAURI || !pl.open) return;
  call("player_upscale", { mode: is4K(pl.ctx?.stream) ? "off" : upscaleMode() }).catch(() => {});
}

const READ_AHEAD_SECS = 120;

function applyReadAhead() {
  if (!TAURI || !pl.open) return;
  call("player_set", { name: "cache-secs", value: String(READ_AHEAD_SECS) }).catch(() => {});
}

const cachedAhead = () => (pl.s.cache != null ? pl.s.cache - (pl.s.time || 0) : 0);

const STARVE_AFTER_SEEK_MS = 5000;
function watchStarved() {
  const s = pl.s;
  if (!TAURI || pl.starved === pl.session) return;
  if (!pl.reveal && Date.now() > pl.seekUntil + STARVE_AFTER_SEEK_MS) { pl.starvedSince = 0; return; }
  if (!s.loaded || !s.buffering || s.paused || cachedAhead() < 6) { pl.starvedSince = 0; return; }
  pl.starvedSince ||= Date.now();
  if (Date.now() - pl.starvedSince < 1500) return;
  pl.starved = pl.session;
  call("player_set", { name: "demuxer-max-bytes", value: "512KiB" }).catch(() => {});
}

function curTime() {
  if (pl.drag != null) return pl.drag * (pl.s.duration || 0);
  if (Date.now() < pl.seekUntil) return pl.seekTarget;
  return pl.s.time || 0;
}

function togglePause() {
  if (!pl.s.loaded || roomLocked()) return;
  if (room.hold) roomSkipHold(false);
  flash(pl.s.paused ? "play" : "pause");
  pl.s.paused = !pl.s.paused;
  paintState();
  cmd("cycle", "pause");
  wake();
}

function seekTo(t) {
  if (roomLocked()) { paintTime(); return; }
  const d = pl.s.duration || 0;
  const target = Math.max(0, d ? Math.min(d - 1, t) : t);
  pl.seekTarget = target;
  pl.seekUntil = Date.now() + 2500;
  paintTime();
  cmd("seek", target.toFixed(2), "absolute");
}

function seekBy(dt) {
  if (!pl.s.loaded || roomLocked() || isTvCtx()) return;
  flash(dt < 0 ? "back10" : "fwd10");
  seekTo(curTime() + dt);
  wake();
}

const bright = { level: null, touched: false, want: null, timer: null };

function readBrightness() {
  bright.level = PHONE_APP ? null : 1;
  if (PHONE_APP) call("screen_brightness", {}).then((v) => { if (!bright.touched) bright.level = v; }).catch(() => {});
}

function setBrightness(v) {
  bright.level = v;
  bright.touched = true;
  if (!PHONE_APP) { pl.ui.dim.style.opacity = String(((1 - v) * 0.85).toFixed(3)); return; }
  bright.want = Math.max(0.01, v);
  if (bright.timer) return;
  bright.timer = setTimeout(() => { bright.timer = null; call("screen_brightness", { level: bright.want }).catch(() => {}); }, 40);
}

function restoreBrightness() {
  clearTimeout(bright.timer);
  bright.timer = null;
  if (bright.touched && PHONE_APP) call("screen_brightness", { level: -1 }).catch(() => {});
  if (pl.ui) pl.ui.dim.style.opacity = "0";
  bright.touched = false;
  bright.level = null;
}

function showLevel(side) {
  const ui = pl.ui;
  const vol = side === "vol";
  const value = vol ? (pl.s.mute ? 0 : pl.s.volume ?? 100) : bright.level ?? 1;
  const pct = vol ? Math.round(value) : Math.round(value * 100);
  ui.level.className = `pl-level ${vol ? "right" : "left"}`;
  ui.levelIcon.innerHTML = vol ? (pct === 0 ? ICON.mute : ICON.vol) : ICON.sun;
  ui.levelFill.style.height = `${Math.min(100, vol ? value / 1.5 : value * 100)}%`;
  ui.levelText.textContent = `${pct}%`;
  clearTimeout(ui.levelTimer);
  ui.level.hidden = false;
}

function hideLevel() {
  const ui = pl.ui;
  clearTimeout(ui.levelTimer);
  ui.levelTimer = setTimeout(() => { ui.level.hidden = true; }, 700);
}

function setVolume(v) {
  const vol = Math.max(0, Math.min(150, v));
  pl.s.volume = vol;
  pl.ui.vol.value = String(vol);
  paintState();
  setProp("volume", vol);
  if (pl.s.mute) cmd("set", "mute", "no");
}

const RELEASES = "https://github.com/WallisSkill/stremio-display/releases/download";
const APPS = [
  ["iPhone", `${RELEASES}/ios/WiSTV.ipa`, ".ipa", "set.appIos"],
  ["Android", `${RELEASES}/android/WiSTV.apk`, ".apk", "set.appAndroid"],
  ["Windows", `${RELEASES}/windows/WiSTV-setup.exe`, ".exe", "set.appWindows"],
  ["Linux", `${RELEASES}/linux/WiSTV-linux-amd64.deb`, ".deb", "set.appLinux"],
  ["LG TV", `${RELEASES}/webos/WiSTV-LG.ipk`, ".ipk", "set.appLg"],
];
const IPHONE_FS =!TAURI && !document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen;
const STANDALONE = !TAURI && (navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches);

async function setMini(on) {
  if (!pl.miniOk || (on && !pl.open)) return;
  let now = false;
  try { now = !!(await call("player_mini", { on })); } catch (e) { toast(e, true); return; }
  applyMini(now);
}

function applyMini(on) {
  pl.mini = on;
  if (MINI_CLASS) document.body.classList.toggle(MINI_CLASS, on);
  if (PHONE_APP && !ANDROID && pl.miniAuto) { document.body.classList.toggle("pip", on); document.body.classList.toggle("pip-dark", on); }
  if (ANDROID && pl.open) {
    if (on && pl.bgVideo) { pl.bgVideo = false; call("player_background", { hidden: false }).catch(() => {}); }
    else if (!on && document.hidden && !pl.bgVideo) { pl.bgVideo = true; call("player_background", { hidden: true }).catch(() => {}); }
  }
  if (on && pl.menu) toggleMenu(null);
  if (pl.open) wake();
}

async function toggleFullscreen() {
  if (pl.mini && MINI_CLASS === "mini") { setMini(false); return; }
  if (IPHONE_FS && !pl.fs) { toggleMenu("fullscreen"); return; }
  try { pl.fs = await call("player_fullscreen", {}); } catch (e) { toast(e, true); }
  pl.ui.fs.innerHTML = pl.fs ? ICON.unfull : ICON.full;
}

function nativeFullscreen() {
  const p = call("player_fullscreen", { on: true });
  pl.menu = null;
  renderMenu();
  p.then((on) => { pl.fs = on; pl.ui.fs.innerHTML = on ? ICON.unfull : ICON.full; }, (e) => toast(e, true));
}

function paintTime() {
  const ui = pl.ui;
  const live = isTvCtx();
  ui.seek.classList.toggle("live", live);
  ui.time.classList.toggle("live", live);
  if (live) {
    ui.seek.classList.remove("off");
    ui.time.textContent = tr("pl.live");
    return;
  }
  const d = pl.s.duration || 0;
  const t = curTime();
  const f = d > 0 ? Math.min(1, t / d) : 0;
  ui.fill.style.width = `${f * 100}%`;
  ui.knob.style.left = `${f * 100}%`;
  const cacheEnd = pl.s.cache != null ? pl.s.cache : t;
  ui.buf.style.width = d > 0 ? `${Math.min(100, (Math.max(cacheEnd, t) / d) * 100)}%` : "0%";
  ui.time.textContent = d > 0 ? `${secs(t)} / ${secs(d)}` : pl.s.loaded ? secs(t) : "";
  ui.seek.classList.toggle("off", !(d > 0));
}

function paintState() {
  const ui = pl.ui;
  const s = pl.s;
  ui.play.innerHTML = s.paused ? ICON.play : ICON.pause;
  ui.play.title = s.paused ? tr("pl.play") : tr("pl.pause");
  ui.miniPlay.innerHTML = ui.play.innerHTML;
  ui.miniPlay.title = ui.play.title;
  const showSpin = !s.loaded || s.buffering;
  ui.spin.hidden = !showSpin;
  ui.bufText.textContent = pl.waitHost ? tr("room.waitPick", { name: roomHostName() }) : !s.loaded ? (pl.ctx?.stream?.infoHash ? tr("pl.loadingTorrent") : tr("pl.opening")) : s.cachePercent != null && s.cachePercent < 100 ? tr("pl.buffering", { n: Math.round(s.cachePercent) }) : "";
  if (document.activeElement !== ui.vol && s.volume != null) ui.vol.value = String(Math.round(s.volume));
  ui.volBtn.innerHTML = s.mute || s.volume === 0 ? ICON.mute : ICON.vol;
  ui.vol.style.setProperty("--v", `${((s.mute ? 0 : s.volume ?? 100) / 150) * 100}%`);
  ui.speedVal.textContent = `${s.speed && s.speed !== 1 ? +s.speed.toFixed(2) : 1}×`;
  const guest = roomGuest();
  const nx = guest ? null : nextEpisode();
  ui.next.hidden = !nx && (guest || !tvNeighbour(1));
  ui.eps.hidden = guest || !((pl.ctx?.m?.videos || []).length > 1);
  ui.src.hidden = guest;
  ui.speed.hidden = guest || isTvCtx();
  ui.back10.hidden = isTvCtx();
  ui.fwd10.hidden = isTvCtx();
  const left = (s.duration || 0) - (s.time || 0);
  const seg = s.loaded && !guest ? skipSegment() : null;
  const showUp = !!nx && s.loaded && s.duration > 300 && left > 0 && (left <= 90 || seg?.kind === "outro");
  const skip = seg && seg.kind !== "outro" ? seg : null;
  const skipKey = skip ? `${skip.kind}|${skip.start}` : "";
  if (skipKey !== ui.skip.dataset.seg) {
    ui.skip.dataset.seg = skipKey;
    ui.skip.innerHTML = skip ? `${ICON.next}<span>${tr(skip.kind === "recap" ? "pl.skipRecap" : "pl.skipIntro")}</span>` : "";
  }
  ui.skip.hidden = !skip || showUp;
  if (showUp && ui.nextUp.hidden) ui.nextUp.innerHTML = `${ICON.next}<span>${tr("pl.next")} · ${epShort(nx)}</span>`;
  ui.nextUp.hidden = !showUp;
  ui.root.classList.toggle("paused", !!s.paused);
  paintTime();
  fitActions();
}

function fitActions() {
  const ui = pl.ui;
  const row = ui?.actions;
  if (!row || ui.root.hidden) return;
  const sig = `${innerWidth}|${ui.speedVal.textContent}|${[...row.children].map((b) => (b.hidden ? 0 : 1)).join("")}`;
  if (sig === ui.fitSig) return;
  ui.fitSig = sig;
  row.classList.remove("stack", "bare");
  const over = () => row.scrollWidth > row.clientWidth + 1;
  if (over()) row.classList.add("stack");
  if (over()) row.classList.add("bare");
}

function onPlayerState(s) {
  if (!pl.open || s.session !== pl.session) return;
  if (s.tracks) pl.tracks = s.tracks;
  if (s.chapters) pl.chapters = s.chapters;
  const wasLoaded = pl.s.loaded;
  const wasBuffering = !!pl.s.buffering;
  pl.s = { ...pl.s, ...s };
  if (pl.stalls?.session !== pl.session) pl.stalls = { session: pl.session, n: 0 };
  if (s.buffering && !wasBuffering && wasLoaded && !pl.s.paused) pl.stalls.n++;
  if (s.time != null) pl.timeAt = performance.now();
  if (Date.now() < pl.seekUntil && Math.abs((s.time || 0) - pl.seekTarget) < 1.5 && !s.buffering) pl.seekUntil = 0;
  if (s.loaded && !wasLoaded) {
    const session = pl.session;
    applyFill(fillMode);
    applyAudioLayout();
    applyUpscale();
    applyReadAhead();
    pl.subSpeed = 1;
    if (pl.syncOk == null) call("subtitle_listen", { on: false }).then(() => { pl.syncOk = true; }, () => { pl.syncOk = false; });
    holdForSubs(session);
    setTimeout(() => preListen(session), 900);
    setTimeout(() => autoSub(session), 600);
    pl.reveal = { at: Date.now(), t0: s.time || 0 };
  }
  watchStarved();
  followSegs();
  if (s.tracks && wasLoaded) autoSubSync(pl.session);
  checkSubHold();
  followSubHeight();
  if (pl.reveal && frameShown()) revealVideo();
  srcTimeSave(false);
  if ((MINI_CLASS === "pip" || pl.miniAuto) && pl.miniOk && s.paused != null && !!s.paused !== pl.pipPaused) {
    pl.pipPaused = !!s.paused;
    call("player_mini_sync", { paused: pl.pipPaused }).catch(() => {});
  }
  paintState();
  if (pl.menu === "tracks" && s.tracks) renderMenu();
  else if (pl.ui.delayVal && s.subDelay != null) pl.ui.delayVal.textContent = delayText(s.subDelay);
  if (room.host) hostWatch();
}

function frameShown() {
  const s = pl.s;
  const waited = Date.now() - pl.reveal.at;
  if (!s.loaded || s.buffering) return false;
  return Math.abs((s.time || 0) - pl.reveal.t0) > 0.12 || (!!s.paused && waited > 700) || waited > 6000;
}

function revealVideo() {
  if (!pl.reveal) return;
  pl.reveal = null;
  clearTimeout(pl.revealTimer);
  pl.ui.root.classList.remove("loading");
  document.body.classList.add(EXT_VIDEO ? "ext-video" : "see-through");
  wake();
}

const SRC_TIMES = "wistv.srcTimes";
const SRC_TIMES_KEEP = 500;
let srcTimesMemo = null;

function srcKey(c) {
  const s = c?.stream;
  if (!s || s.fromRoom || !c.vid || String(c.vid).startsWith("local:")) return null;
  const file = s.behaviorHints?.filename;
  const id = s.infoHash ? `${String(s.infoHash).toLowerCase()}:${s.fileIdx ?? ""}` : file ? `${c.addon || ""}:${file}` : s.url ? String(s.url).split(/[?#]/)[0] : null;
  return id ? `${c.vid}|${id}` : null;
}

function srcTimes() {
  if (srcTimesMemo) return srcTimesMemo;
  let all = null;
  try { all = JSON.parse(localStorage.getItem(SRC_TIMES)); } catch (e) {}
  srcTimesMemo = all && typeof all === "object" && !Array.isArray(all) ? all : {};
  return srcTimesMemo;
}

function srcTimeSave(force) {
  const key = srcKey(pl.ctx);
  const d = pl.s.duration;
  const p = pl.s.time;
  if (!key || !pl.s.loaded || !(d > 0) || !Number.isFinite(p)) return;
  const t = Date.now();
  if (!force && t - (pl.srcSavedAt || 0) < 5000) return;
  pl.srcSavedAt = t;
  const all = srcTimes();
  delete all[key];
  all[key] = { d: Math.round(d), p: Math.round(Math.min(d, Math.max(0, p))), at: t };
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - SRC_TIMES_KEEP))) delete all[k];
  try { localStorage.setItem(SRC_TIMES, JSON.stringify(all)); } catch (e) {}
}

function srcTimeText(vid, stream, addon) {
  const v = srcTimes()[srcKey({ vid, stream, addon })];
  if (!v || !(v.d > 0)) return "";
  const len = tr("src.length", { time: secs(v.d) });
  if (v.p >= v.d - Math.max(30, v.d * 0.04)) return `${len} · ${tr("src.watchedAll")}`;
  return v.p >= 20 ? `${len} · ${tr("src.watched", { time: secs(v.p) })}` : len;
}

const INTRO_MARKS = [
  ["recap", /^(recap|previously|last time|tóm tắt|前情)/i],
  ["intro", /^(intro|opening|op(\s*\d+)?$|title sequence|theme song|main title|mở đầu|片头)/i],
  ["outro", /^(credits|end credits|ending|ed(\s*\d+)?$|outro|closing|nhạc kết|kết thúc|片尾)/i],
];
const introCache = new Map();

function introLookup(c) {
  pl.intro = null;
  const m = /^(tt\d{5,10})(?::(\d+):(\d+))?$/.exec(String(c?.vid || ""));
  if (!m) return;
  const key = m[0];
  if (introCache.has(key)) { pl.intro = introCache.get(key); return; }
  const session = () => pl.ctx === c;
  const args = m[2] ? { imdb: m[1], season: +m[2], episode: +m[3] } : { imdb: m[1] };
  call("intro_times", args).then((v) => {
    const r = v && typeof v === "object" ? v : null;
    introCache.set(key, r);
    if (session()) { pl.intro = r; paintState(); }
  }, () => {});
}

function introSegments() {
  const d = pl.s.duration || 0;
  const out = [];
  const ch = (pl.chapters || []).filter((c) => Number.isFinite(c.time)).sort((a, b) => a.time - b.time);
  ch.forEach((c, i) => {
    const kind = INTRO_MARKS.find(([, re]) => re.test(String(c.title || "").trim()))?.[0];
    const end = i + 1 < ch.length ? ch[i + 1].time : d;
    if (kind && end > c.time) out.push({ kind, start: c.time, end, from: "file" });
  });
  const db = pl.intro;
  if (db) for (const kind of ["recap", "intro", "outro"]) {
    const s = db[kind];
    if (!s || out.some((o) => o.kind === kind)) continue;
    const start = Number(s.start_ms) / 1000;
    const end = Number(s.end_ms) / 1000;
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) out.push({ kind, start, end, from: "db" });
  }
  return out.filter((o) => {
    const len = o.end - o.start;
    if (len < 5) return false;
    if (o.kind === "outro") return !d || o.start < d;
    return len <= 600 && (!d || o.end < d - 5);
  });
}

function skipSegment() {
  const t = curTime();
  return introSegments().find((o) => t >= o.start && t < o.end - 1 && !pl.skipped.has(`${o.kind}|${o.start}`)) || null;
}

function skipNow() {
  const seg = skipSegment();
  if (!seg || seg.kind === "outro") return;
  pl.skipped.add(`${seg.kind}|${seg.start}`);
  seekTo(seg.end);
  paintState();
  wake();
}

function nextEpisode() {
  const c = pl.ctx;
  if (!c || !c.m || !Array.isArray(c.m.videos)) return null;
  const list = c.m.videos.filter((v) => v.id).sort(epSort);
  const i = list.findIndex((v) => v.id === c.vid);
  if (i < 0) return null;
  const curSeason = list[i].season ?? 0;
  const now = new Date();
  return list.slice(i + 1).find((v) => ((v.season ?? 0) !== 0 || curSeason === 0) && (!v.released || new Date(v.released) <= now)) || null;
}

function sameSource(groups, c) {
  const bg = c.stream?.behaviorHints?.bingeGroup;
  if (bg) {
    for (const g of groups) {
      const s = g.streams.find((x) => x.behaviorHints?.bingeGroup === bg);
      if (s) return { stream: s, addon: g.addon };
    }
  }
  const g = c.addon && groups.find((x) => x.addon === c.addon);
  if (!g || !g.streams.length) return null;
  const tag = quality(c.stream || {}).tags[0]?.[0];
  const s = (tag && g.streams.find((x) => quality(x).tags[0]?.[0] === tag)) || g.streams[0];
  return { stream: s, addon: g.addon };
}

async function playEpisode(v, auto) {
  const c = pl.ctx;
  if (!c || !v || roomLocked()) return false;
  srcTimeSave(true);
  const session = ++pl.session;
  pl.held = true;
  call("player_stop", { keep: true }).catch(() => {});
  pl.menu = null;
  renderMenu();
  pl.ui.root.classList.add("loading");
  document.body.classList.remove("see-through", "ext-video");
  pl.s = { ...pl.s, loaded: false };
  pl.reveal = null;
  pl.ui.title.textContent = c.m.name;
  pl.ui.sub.textContent = epName(v);
  paintState();
  let early = null;
  const e = await watchStreams(c.m.type, v.id, (e) => {
    if (early || pl.session !== session) return;
    const hit = sameSource(loadedGroups(e), c);
    if (hit && (e.done || !c.stream?.behaviorHints?.bingeGroup || hit.stream.behaviorHints?.bingeGroup === c.stream.behaviorHints.bingeGroup)) {
      early = hit;
      const entry = libEntry(c.m.id);
      const resume = entry?.state?.video_id === v.id ? entry.state.timeOffset || 0 : 0;
      startPlayback(c.m, v.id, epName(v), hit.stream, resume, hit.addon);
    }
  });
  if (pl.session !== session || early) return true;
  const groups = loadedGroups(e);
  const pick = sameSource(groups, c);
  if (pick) {
    const entry = libEntry(c.m.id);
    const resume = entry?.state?.video_id === v.id ? entry.state.timeOffset || 0 : 0;
    startPlayback(c.m, v.id, epName(v), pick.stream, resume, pick.addon);
  } else {
    closePlayer(false);
    openStreams(c.m, v.id, epName(v));
    toast(auto ? tr("ep.pickNext") : tr("ep.noSame"));
  }
  return true;
}

const playNext = (auto) => (isTvCtx() ? !auto && zapChannel(1) : playEpisode(nextEpisode(), auto));

function renderEpisodes(box) {
  const c = pl.ctx;
  const vids = (c?.m?.videos || []).filter((v) => v.id).sort(epSort);
  const seasons = [...new Set(vids.map((v) => v.season ?? 0))].sort((a, b) => (a === 0) - (b === 0) || a - b);
  if (pl.epSeason == null || !seasons.includes(pl.epSeason)) pl.epSeason = (vids.find((v) => v.id === c.vid) || {}).season ?? seasons[0];
  const now = new Date();
  const list = h("div", { class: "pl-eps" }, vids.filter((v) => (v.season ?? 0) === pl.epSeason).map((v) => {
    const cur = v.id === c.vid;
    const date = v.released ? new Date(v.released) : null;
    const future = date && date > now;
    const note = cur ? tr("ep.watching") : future ? tr("ep.airs", { date: formatDate(date) }) : date && !isNaN(date) ? formatDate(date) : "";
    const num = v.episode ?? v.number ?? "?";
    const thumb = v.thumbnail
      ? h("span", { class: "pl-ep-thumb" }, h("img", { src: v.thumbnail, alt: "", loading: "lazy", onerror: (e) => e.target.remove() }), h("span", { class: "pl-ep-badge" }, num))
      : h("span", { class: "pl-ep-n" }, num);
    return h("button", { class: `pl-ep ${v.thumbnail ? "thumb" : ""} ${cur ? "on" : ""}`, tabindex: "-1", disabled: future || null, onclick: () => { if (!cur) playEpisode(v, false); } },
      thumb,
      h("div", {}, h("b", {}, v.title || v.name || tr("ep.n", { n: v.episode ?? "" })), note ? h("small", {}, note) : null));
  }));
  box.className = "pl-menu episodes";
  put(box, 
    h("h4", {}, tr("ep.list")),
    seasons.length > 1 ? h("div", { class: "pl-seasons" }, seasons.map((s) => h("button", { class: `pl-mini ${s === pl.epSeason ? "on" : ""}`, tabindex: "-1", onclick: () => { pl.epSeason = s; renderMenu(); } }, s === 0 ? tr("ep.special") : tr("ep.season", { n: s })))) : null,
    list);
  requestAnimationFrame(() => list.querySelector(".pl-ep.on")?.scrollIntoView({ block: "center" }));
}

function toggleMenu(kind) {
  if (kind === "sources" && pl.menu !== "sources" && roomLocked()) return;
  pl.menu = kind && pl.menu !== kind ? kind : null;
  if (pl.menu === "tracks" && pl.subs === null) loadAddonSubs();
  if (pl.menu === "sources") loadSources();
  renderMenu();
  wake();
}

function trackLabel(t) {
  const bits = [langName(t.lang), t.title && t.title !== t.lang ? t.title : ""].filter(Boolean);
  if (t.type === "audio") {
    if (t.codec) bits.push(String(t.codec).toUpperCase());
    if (t.channels) bits.push(`${t.channels}ch`);
  }
  if (t.external) bits.push(tr("trk.external"));
  return bits.join(" · ") || `${t.type === "audio" ? tr("trk.audio") : tr("set.subs")} ${t.id}`;
}

function menuItem(label, on, onclick, extra) {
  const notes = [].concat(extra || []).filter(Boolean).map((x) => (typeof x === "string" ? h("small", {}, x) : x));
  return h("button", { class: `pl-item ${on ? "on" : ""}`, tabindex: "-1", onclick }, h("i", { html: on ? ICON.check : "" }), h("span", {}, label), notes);
}

const subInfo = new Map();
const subInfoQueue = [];
let subInfoBusy = 0;

function wantSubInfo(url) {
  if (subInfo.has(url)) return;
  subInfo.set(url, null);
  trimMap(subInfo, SUBINFO_KEEP);
  subInfoQueue.push(url);
  pumpSubInfo();
}

function pumpSubInfo() {
  while (subInfoBusy < 3 && subInfoQueue.length) {
    const url = subInfoQueue.shift();
    subInfoBusy++;
    call("subtitle_info", { url })
      .then((v) => subInfo.set(url, v || { credits: [] }), () => subInfo.set(url, { credits: [] }))
      .finally(() => { subInfoBusy--; paintSubCredit(url); paintSubMatch(url); pumpSubInfo(); if (!subInfoBusy && !subInfoQueue.length) reorderAddonSubs(); });
  }
}

function reorderAddonSubs() {
  if (pl.menu !== "tracks" || !pl.ui?.menu) return;
  const col = $(".pl-col-head", pl.ui.menu)?.parentElement;
  if (!col) return;
  const all = addonSubList();
  const only = sourceFilter("subfilter", [...countBy(all, subSource).keys()]);
  const want = (only ? all.filter((s) => subSource(s) === only) : all).map((s) => s.url).join("\n");
  const have = [...col.querySelectorAll(".pl-item .pl-match")].map((el) => el.dataset.url).join("\n");
  if (want === have) return;
  const top = col.scrollTop;
  renderMenu();
  const fresh = $(".pl-col-head", pl.ui.menu)?.parentElement;
  if (fresh) fresh.scrollTop = top;
}

const subCredit = (url) => (subInfo.get(url)?.credits || []).join(" · ");

function paintSubCredit(url) {
  const text = subCredit(url);
  for (const el of $$(".pl-credit", pl.ui?.menu || document)) {
    if (el.dataset.url !== url) continue;
    el.textContent = text ? tr("sub.credit", { name: text }) : "";
    el.hidden = !text;
  }
}

const srcKind = (x) => {
  const v = String(x || "").toLowerCase();
  return /blu|bdrip|brrip|bdremux|remux/.test(v) ? "BluRay" : /web/.test(v) ? "WEB" : /hdtv/.test(v) ? "HDTV" : /dvd/.test(v) ? "DVD" : "";
};
const SRC_RE = /\b(WEB-?DL|WEBRip|WEB|BluRay|BDRip|BRRip|BDRemux|Remux|HDTV|DVDRip)\b/i;

function streamRelease() {
  const s = pl.ctx?.stream || {};
  const file = String(s.behaviorHints?.filename || "").trim();
  const text = [file, s.title, s.description, s.name].filter(Boolean).join("\n");
  const group = (file || text).match(/-([A-Za-z0-9]+)(?:\.(?:mkv|mp4|avi|ts|m2ts|webm))?\s*$/m)?.[1] || "";
  return { group: group.toLowerCase(), label: group, source: srcKind(text.match(SRC_RE)?.[1]) };
}

function subRelease(s) {
  const names = [...String(s?.movieReleaseName || "").split(/\r?\n/), s?.subtitleFileName || ""].map((x) => String(x).trim()).filter(Boolean);
  const groups = new Set();
  for (const n of names) {
    const tail = n.replace(/\.(srt|ass|ssa|vtt|sub|zip)$/i, "").match(/-([A-Za-z0-9]+)$/)?.[1];
    if (tail) groups.add(tail.toLowerCase());
  }
  if (s?.releaseGroup) groups.add(String(s.releaseGroup).replace(/\.[a-z]{2,3}$/, "").toLowerCase());
  return { groups, source: srcKind(s?.releaseFormat || names.join(" ").match(SRC_RE)?.[1]) };
}

function subMatch(s, info) {
  const notes = [];
  let level = null;
  const d = pl.s.duration || 0;
  const e = info?.end > 0 ? info.end / 1000 : 0;
  if (d > 0 && e > 0) {
    const gap = d - e;
    const ratio = e / d;
    const fps = Math.abs(ratio - 25 / 23.976) < 0.006 || Math.abs(ratio - 23.976 / 25) < 0.006;
    if (gap < -20) { level = "bad"; notes.push(tr("sub.matchLong", { sub: secs(e), film: secs(d), d: secs(-gap) })); }
    else if (gap <= Math.max(180, d * 0.12)) { level = "ok"; notes.push(tr("sub.matchOk", { sub: secs(e), film: secs(d) })); }
    else { level = "warn"; notes.push(tr("sub.matchShort", { sub: secs(e), film: secs(d), d: secs(gap) })); }
    if (fps && level !== "ok") notes.push(tr("sub.matchFps"));
  }
  if (s) {
    const st = streamRelease();
    const sr = subRelease(s);
    if (st.group && sr.groups.has(st.group)) notes.push(tr("sub.sameGroup", { name: st.label }));
    else if (st.source && sr.source && st.source !== sr.source) {
      notes.push(tr("sub.otherSource", { sub: sr.source, film: st.source }));
      if (!level) level = "warn";
    }
  }
  if (!notes.length && info === null) return { level: "wait", text: tr("sub.matchWait") };
  return { level, text: notes.join(" · ") };
}

function subMatchAll(url, s, info) {
  const m = subMatch(s, info);
  const sync = syncNote(url);
  if (!sync) return m;
  return { level: sync.level === "ok" ? "ok" : sync.level === "bad" ? "bad" : m.level === "bad" ? "bad" : "warn", text: [sync.text, m.level === "wait" ? "" : m.text].filter(Boolean).join(" · ") };
}

function matchNote(url, s) {
  const m = subMatchAll(url, s, subInfo.get(url));
  const el = h("small", { class: `pl-match ${m.level || ""}`, "data-url": url, hidden: !m.text }, m.text);
  el._sub = s;
  return el;
}

function paintSubMatch(url) {
  for (const el of $$(".pl-match", pl.ui?.menu || document)) {
    if (el.dataset.url !== url) continue;
    const m = subMatchAll(url, el._sub, subInfo.get(url));
    el.className = `pl-match ${m.level || ""}`;
    el.textContent = m.text;
    el.hidden = !m.text;
  }
}

function releaseSummary(s) {
  const names = String(s.movieReleaseName || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const groups = [];
  const res = new Set();
  for (const n of names) {
    const tail = n.match(/-([^\s\-[\]()]+)$/)?.[1]?.replace(/\.[a-z]{2,3}$/, "");
    if (tail && !groups.includes(tail)) groups.push(tail);
    const r = n.match(/\b(\d{3,4}p)\b/i)?.[1]?.toLowerCase();
    if (r) res.add(r);
  }
  const group = String(s.releaseGroup || "").replace(/\.[a-z]{2,3}$/, "");
  if (group && !groups.includes(group)) groups.unshift(group);
  const source = s.releaseFormat || names.join(" ").match(/\b(WEB-?DL|WEBRip|BluRay|BDRip|BRRip|HDTV|DVDRip|HDRip|WEB)\b/i)?.[1] || "";
  const fps = Number(s.fpsMilli) > 0 ? `${(Number(s.fpsMilli) / 1000).toFixed(3).replace(/\.?0+$/, "")} fps` : "";
  const parts = [source, [...res].join("/"), fps].filter(Boolean);
  if (groups.length) parts.push(names.length > 1 ? tr("src.matches", { n: names.length, list: `${groups.slice(0, 5).join(", ")}${groups.length > 5 ? "…" : ""}` }) : tr("src.group", { name: groups[0] }));
  return parts.join(" · ");
}

function subLabel(s) {
  const label = String(s.label || "").replace(/\s+/g, " ").trim();
  return label && label !== String(s.lang || "") && label !== langName(s.lang) ? label : "";
}

function subFileName(s) {
  const name = String(s.subtitleFileName || "").trim();
  return name && !/^\d+$/.test(name) ? name : "";
}

const delayText = (v) => `${(Math.round((v || 0) * 10) / 10).toFixed(1)}s`;
function nudgeDelay(step) {
  syncStop();
  const segs = liveSegs();
  if (segs) segs.list = segs.list.map(([at, d]) => [at, Math.round((d + step) * 1000) / 1000]);
  else pl.syncDelay = null;
  const next = Math.round(((pl.s.subDelay || 0) + step) * 10) / 10;
  pl.s.subDelay = next;
  saveTiming(currentSubUrl(), next, pl.subSpeed || 1, segs?.list);
  if (pl.ui.delayVal) pl.ui.delayVal.textContent = delayText(next);
  call("player_command", { args: ["add", "sub-delay", String(step)] }).catch(() => setProp("sub-delay", next));
}
function pickSub(id) {
  pl.s.sid = id;
  pl.tracks = pl.tracks.map((t) => (t.type === "sub" ? { ...t, selected: id !== "no" && t.id === id } : t));
  setProp("sid", id);
  renderMenu();
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function setSpeed(v) {
  pl.s.speed = v;
  setProp("speed", v);
  renderMenu();
  paintState();
}

function chooseSub(t) {
  if (!t) { rememberSub({ off: true }); pickSub("no"); syncDelayFor(null); return; }
  rememberSub(t.external ? { lang: t.lang, url: t.file || undefined } : { lang: t.lang, title: t.title });
  pickSub(t.id);
  syncDelayFor(t.external ? t.file : null);
}

const SYNC_MAX = 15;
const SYNC_EVERY = 30000;
const SYNC_POLL = 3000;
const SYNC_PATIENCE = 300;
const SYNC_MOVE = 0.1;
const SEG_AHEAD = 15;
const SUB_HOLD_MAX = 15000;
const SUB_HOLD_GRACE = 1500;
const SEG_HOLD = 0.6;
const TIMING_KEEP = 300;
const TEXT_SUBS = new Set(["subrip", "srt", "ass", "ssa", "webvtt", "mov_text", "text"]);
const syncState = () => (pl.sync?.session === pl.session ? pl.sync : null);
const syncResult = (url) => syncState()?.res?.get(url) || null;
const delayAt = (list, t) => list.reduce((d, [at, x]) => (t >= at ? x : d), list[0][1]);
const resultDelay = (r) => (r.segments?.length ? delayAt(r.segments, pl.s.time || 0) : r.delay);
const shiftNow = (r) => resultDelay(r) + (pl.s.time || 0) * ((r.speed || 1) - 1);
const liveSegs = () => (pl.segs?.session === pl.session && pl.segs.url === currentSubUrl() && pl.syncDelay === pl.session ? pl.segs : null);
const syncGood = (r) => !!r && !r.error && r.sure && Number.isFinite(r.delay);

function refTrack() {
  const rank = (t) => (sameLang(t.lang, "en") ? 0 : 4) + (/sdh|\bcc\b|hearing/i.test(t.title || "") ? 1 : 0);
  return pl.tracks
    .filter((t) => t.type === "sub" && !t.external && !t.forced && !/forced/i.test(t.title || "") && TEXT_SUBS.has(String(t.codec || "").toLowerCase()))
    .sort((a, b) => rank(a) - rank(b))[0] || null;
}

const currentSubUrl = () => pl.tracks.find((t) => t.type === "sub" && t.selected && t.external)?.file || null;
const timingKey = (url) => (pl.ctx?.vid && url ? `${pl.ctx.vid}|${url}` : null);

function savedTiming(url) {
  const k = timingKey(url);
  const v = k ? pref("subtiming", {})?.[k] : null;
  return v && Number.isFinite(v.d) ? v : null;
}

const saveTiming = (url, d, r, segs) => keepTiming(timingKey(url), d, r, segs);
function keepTiming(k, d, r, segs) {
  if (!k) return;
  const kept = Object.entries(pref("subtiming", {}) || {}).filter(([x]) => x !== k).slice(-(TIMING_KEEP - 1));
  const v = { d: Math.round(d * 1000) / 1000, r: r || 1, at: Date.now() };
  if (segs?.length > 1) v.s = segs;
  setPref("subtiming", Object.fromEntries([...kept, [k, v]]));
}

function applyTiming(d, r = 1) {
  pl.s.subDelay = d;
  pl.subSpeed = r;
  setProp("sub-speed", String(r));
  setProp("sub-delay", d.toFixed(3));
  if (pl.ui.delayVal) pl.ui.delayVal.textContent = delayText(d);
}

function useTiming(url, d, r, segs) {
  pl.syncDelay = pl.session;
  pl.segs = Array.isArray(segs) && segs.length > 1 ? { session: pl.session, url, list: segs } : null;
  applyTiming(pl.segs ? delayAt(segs, pl.s.time || 0) : d, r);
}

const segClock = () => (pl.s.time || 0) + (pl.s.paused || !pl.timeAt ? 0 : ((performance.now() - pl.timeAt) / 1000) * (pl.s.speed || 1));

function setSegDelay(d) {
  if (Math.abs((pl.s.subDelay || 0) - d) <= 0.05) return;
  applyTiming(d, pl.subSpeed || 1);
  syncRepaint();
}

function followSegs() {
  clearTimeout(pl.segTimer);
  const segs = liveSegs();
  if (!segs) return;
  let t = segClock();
  if (segs.passed != null && t < segs.passed && t > segs.passed - SEG_HOLD) t = segs.passed;
  setSegDelay(delayAt(segs.list, t));
  if (pl.s.paused) return;
  const next = segs.list.find(([at]) => at > t);
  const wait = next ? (next[0] - t) / (pl.s.speed || 1) : Infinity;
  if (wait > SEG_AHEAD) return;
  pl.segTimer = setTimeout(() => {
    if (liveSegs() !== segs || pl.s.paused) return;
    segs.passed = next[0];
    setSegDelay(next[1]);
  }, wait * 1000);
}

function syncDelayFor(url) {
  const st = syncState();
  if (st?.follow && st.follow !== url) syncStop();
  const r = url ? syncResult(url) : null;
  const kept = url ? savedTiming(url) : null;
  if (syncGood(r)) useTiming(url, r.delay, r.speed, r.segments);
  else if (kept) useTiming(url, kept.d, kept.r, kept.s);
  else if (pl.syncDelay === pl.session) {
    pl.syncDelay = null;
    pl.segs = null;
    applyTiming(0, 1);
  }
}

function syncCandidates() {
  const list = addonSubList();
  const want = subLang ? list.filter((s) => sameLang(s.lang, subLang)) : [];
  return (want.length ? want : list).slice(0, SYNC_MAX);
}

function syncRepaint() {
  if (pl.menu !== "tracks") return;
  const btn = $(".pl-sync", pl.ui.menu);
  const st = syncState();
  if (btn && st) btn.lastChild.textContent = syncLabel(st);
  for (const el of $$(".pl-match", pl.ui.menu)) paintSubMatch(el.dataset.url);
}

function syncLabel(st) {
  if (st?.running && st.cues != null && st.cues < st.need) return tr("sub.syncListen", { n: st.cues, need: st.need });
  if (st?.running) return tr("sub.syncRun");
  if (st?.follow) return tr("sub.syncOn");
  return tr("sub.sync");
}

function refListen(track) {
  if (track) {
    quietSet("secondary-sub-visibility", "no");
    quietSet("secondary-sid", track.id);
  } else quietSet("secondary-sid", "no");
  call("subtitle_listen", { on: !!track }).catch(() => {});
}

function syncStop() {
  const st = syncState();
  if (!st) return;
  clearTimeout(st.timer);
  st.follow = null;
  st.running = false;
}

const syncSource = () => !!syncState()?.indexed || !!refTrack();

function preListen(session) {
  if (!pl.syncOk || !pl.open || pl.session !== session) { if (pl.session === session) pl.preDone = session; return; }
  pl.sync = syncState() || { session, res: new Map(), best: null, follow: null };
  call("subtitle_sync", { urls: [] }).then((out) => {
    const st = syncState();
    if (!st || pl.session !== session) return;
    st.indexed = !!out?.state?.indexed;
    pl.preDone = session;
    const ref = st.indexed ? null : refTrack();
    if (ref && !st.listening) { st.listening = true; refListen(ref); }
    if (pl.menu === "tracks" && !st.running) renderMenu();
    autoSubSync(session);
  }, () => { if (pl.session === session) pl.preDone = session; });
}

function subHoldWanted() {
  if (!TAURI || inRoom()) return false;
  const pick = subPicks()[pl.ctx?.m?.id];
  const want = pick || (subLang ? { lang: subLang } : null);
  if (!want || want.off) return false;
  if (want.url) return true;
  return !pl.tracks.some((t) => t.type === "sub" && !t.external && sameLang(t.lang, want.lang));
}

function holdForSubs(session) {
  if (!subHoldWanted()) return;
  pl.subHold = { session, at: Date.now(), ours: !pl.s.paused };
  if (pl.subHold.ours) quietSet("pause", "yes");
  toast(tr("sub.holdLoading"));
}

function releaseSubHold(session) {
  const hold = pl.subHold;
  if (!hold || hold.session !== session) return;
  pl.subHold = null;
  const t = $("#toast");
  if (t && !t.hidden && t.textContent === tr("sub.holdLoading")) t.hidden = true;
  if (hold.ours && pl.open && pl.session === session) quietSet("pause", "no");
}

function checkSubHold() {
  const hold = pl.subHold;
  if (!hold) return;
  if (hold.session !== pl.session) { pl.subHold = null; return; }
  const waited = Date.now() - hold.at;
  if (waited > SUB_HOLD_GRACE && pl.s.paused === false) { pl.subHold = null; return; }
  if (waited > SUB_HOLD_MAX) { releaseSubHold(hold.session); return; }
  const cur = currentSubUrl();
  if (!cur || pl.preDone !== hold.session) return;
  const st = syncState();
  const syncing = !!st?.indexed && pl.syncOk && pref("subautosync", true) && (!!st.running || pl.autoSynced !== `${hold.session}|${cur}`);
  if (!syncing) releaseSubHold(hold.session);
}

function toggleSubSync() {
  if (syncState()?.follow) {
    syncStop();
    setPref("subautosync", false);
    toast(tr("sub.syncStopped"));
    if (pl.menu === "tracks") renderMenu();
    return;
  }
  setPref("subautosync", true);
  runSubSync();
}

function autoSubSync(session) {
  if (!pl.syncOk || !pref("subautosync", true) || pl.session !== session || syncState()?.running || syncState()?.follow || !currentSubUrl() || !syncSource()) return;
  const key = `${session}|${currentSubUrl()}`;
  if (pl.autoSynced === key) return;
  pl.autoSynced = key;
  runSubSync();
}

async function runSubSync(follow = null, poll = false) {
  const session = pl.session;
  if (!pl.open) return;
  const all = addonSubList();
  const current = currentSubUrl();
  const list = follow ? all.filter((s) => s.url === follow) : current && all.some((s) => s.url === current) ? all.filter((s) => s.url === current) : syncCandidates();
  if (!list.length) return;
  const prev = syncState();
  if (prev?.running && !follow && !poll) return;
  const ref = prev?.indexed ? null : refTrack();
  if (!prev?.indexed && !ref) { if (!follow && !poll) toast(tr("sub.syncNoRef"), true); return; }
  clearTimeout(prev?.timer);
  pl.sync = prev || { session, res: new Map(), best: null, follow: null };
  if (ref && !pl.sync.listening) { pl.sync.listening = true; refListen(ref); }
  if (!follow) pl.sync.running = true;
  if (!follow && !poll && pl.menu === "tracks") renderMenu();
  let again = follow ? SYNC_EVERY : 0;
  try {
    const out = await call("subtitle_sync", { urls: list.map((s) => s.url) });
    if (pl.session !== session) return;
    const st = out?.state || {};
    pl.sync.heard = st.heard;
    pl.sync.cues = st.cues;
    pl.sync.indexed = !!st.indexed;
    pl.sync.need = st.need;
    if (!out?.results?.length) { again = follow ? SYNC_EVERY : SYNC_POLL; return; }
    for (const r of out.results) pl.sync.res.set(r.url, r);
    if (follow) {
      const r = pl.sync.res.get(follow);
      const moved = syncGood(r) && (Math.abs((pl.s.subDelay || 0) - resultDelay(r)) > SYNC_MOVE || Math.abs((pl.subSpeed || 1) - r.speed) > 1e-6);
      if (moved && pl.syncDelay === pl.session) { useTiming(follow, r.delay, r.speed, r.segments); saveTiming(follow, r.delay, r.speed, r.segments); }
      return;
    }
    const best = list.map((s) => ({ s, r: pl.sync.res.get(s.url) })).filter((x) => syncGood(x.r)).sort((a, b) => b.r.corr - a.r.corr)[0];
    if (!best && !st.indexed && (st.heard || 0) < SYNC_PATIENCE) { again = SYNC_POLL; return; }
    pl.sync.best = best?.s.url || null;
    pl.sync.running = false;
    if (best) {
      if (currentSubUrl() !== best.s.url) chooseAddonSub(best.s);
      useTiming(best.s.url, best.r.delay, best.r.speed, best.r.segments);
      saveTiming(best.s.url, best.r.delay, best.r.speed, best.r.segments);
      pl.sync.follow = best.s.url;
      again = st.indexed ? 0 : SYNC_EVERY;
      toast(tr("sub.syncDone", { name: [langName(best.s.lang), subCredit(best.s.url) || subLabel(best.s) || best.s.addon].filter(Boolean).join(" · "), d: delayText(shiftNow(best.r)) }));
    } else {
      toast(tr("sub.syncNone"), true);
      if (pl.sync.listening) { pl.sync.listening = false; refListen(null); }
    }
  } catch (e) {
    if (pl.session === session) { toast(errText(e), true); syncStop(); again = 0; }
  } finally {
    if (pl.session === session && pl.sync) {
      if (again) pl.sync.timer = setTimeout(() => { if (pl.session === session && (pl.sync.follow || pl.sync.running)) runSubSync(pl.sync.follow, true); }, again);
      if (pl.menu === "tracks") { if (follow || (again && pl.sync.running)) syncRepaint(); else renderMenu(); }
    }
  }
}

function syncNote(url) {
  const r = syncResult(url);
  if (!r) return null;
  if (r.error) return { level: "warn", text: tr("sub.syncFail") };
  if (syncGood(r)) return { level: "ok", text: (syncState()?.best === url ? tr("sub.syncBest") + " · " : "") + tr("sub.syncShift", { d: delayText(shiftNow(r)) }) + (r.segments?.length > 1 ? " · " + tr("sub.syncParts", { n: r.segments.length }) : "") + (Math.abs((r.speed || 1) - 1) > 1e-6 ? " · " + tr("sub.syncFps") : "") + (syncState()?.follow === url && !syncState()?.indexed ? " · " + tr("sub.syncFollow") : "") };
  return { level: "bad", text: tr("sub.syncOff") };
}

function subRank(s) {
  const r = syncResult(s.url);
  if (r && !r.error && r.sure) return 5 + (r.corr || 0);
  if (r && !r.error && r.corr != null) return 0;
  const m = subMatch(s, subInfo.get(s.url));
  return m.level === "ok" ? 3 : m.level === "warn" ? 1 : m.level === "bad" ? 0.5 : 2;
}

function addonSubList() {
  if (!Array.isArray(pl.subs)) return [];
  const seen = new Set();
  const rank = new Map();
  const of = (s) => rank.get(s.url) ?? rank.set(s.url, subRank(s)).get(s.url);
  return pl.subs.filter((s) => !seen.has(s.url) && seen.add(s.url)).sort((a, b) => langRank(a.lang) - langRank(b.lang) || String(langName(a.lang) || a.lang).localeCompare(String(langName(b.lang) || b.lang)) || of(b) - of(a)).slice(0, 60);
}

function chooseAddonSub(s) {
  rememberSub({ lang: s.lang, url: s.url });
  const track = pl.added.has(s.url) && pl.tracks.find((t) => t.type === "sub" && t.file === s.url);
  if (track) { pickSub(track.id); syncDelayFor(s.url); return; }
  addAddonSub(s, false);
  syncDelayFor(s.url);
  renderMenu();
  const session = pl.session;
  setTimeout(() => autoSubSync(session), 300);
}

function renderMenu() {
  const box = pl.ui.menu;
  box.hidden = !pl.menu;
  if (box.dataset.kind !== (pl.menu || "")) {
    if (TV_APP && box.contains(document.activeElement)) document.activeElement.blur();
    box.dataset.kind = pl.menu || "";
  }
  if (!pl.menu) { put(box, ); return; }
  fillMenu(box);
  box.prepend(h("button", { class: "pl-menu-x", tabindex: "-1", "aria-label": tr("common.close"), title: tr("common.close"), html: ICON.close, onclick: () => toggleMenu(null) }));
  if (TV_APP && !box.contains(document.activeElement)) plFocusStart();
}

function loadSources() {
  const c = pl.ctx;
  if (!c || (pl.sources && pl.sources.vid === c.vid)) return;
  const vid = c.vid;
  pl.sources = { vid, groups: null, pending: true };
  watchStreams(c.m.type, vid, (e) => {
    if (pl.ctx !== c || pl.sources?.vid !== vid) return;
    pl.sources = { vid, groups: loadedGroups(e), pending: !e.done, error: e.done ? e.error : "" };
    if (pl.menu === "sources") renderMenu();
  });
}

const sameStream = (a, b) => !!a && !!b && (a.url ? a.url === b.url : !!a.infoHash && a.infoHash === b.infoHash && (a.fileIdx ?? null) === (b.fileIdx ?? null));

function switchSource(stream, addon) {
  const c = pl.ctx;
  if (!c || sameStream(stream, c.stream)) { toggleMenu(null); return; }
  const at = Math.floor(curTime() * 1000);
  startPlayback(c.m, c.vid, c.label, stream, at, addon);
}

const subSource = (s) => String(s.label || "").match(/^[^\s·]+?-([^\s·]+)/)?.[1] || s.addon || tr("common.unknown");

function sourceFilter(key, names) {
  const want = pref(key, "");
  return names.includes(want) ? want : "";
}

function filterChips(key, counts) {
  const names = [...counts.keys()];
  if (names.length < 2) return null;
  const cur = sourceFilter(key, names);
  const chip = (value, label, n) => h("button", { class: `pl-mini ${cur === value ? "on" : ""}`, tabindex: "-1", onclick: () => { setPref(key, value); renderMenu(); } }, n == null ? label : `${label} · ${n}`);
  return h("div", { class: "pl-seasons pl-filter" }, chip("", tr("common.all")), ...names.map((x) => chip(x, x, counts.get(x))));
}

const countBy = (items, keyOf) => items.reduce((m, x) => m.set(keyOf(x), (m.get(keyOf(x)) || 0) + 1), new Map());

function renderSources(box) {
  const c = pl.ctx;
  box.className = "pl-menu episodes sources";
  const head = h("h4", {}, tr("src.title"));
  const data = pl.sources;
  if (!data || (data.pending && !data.groups?.length)) { put(box, head, h("div", { class: "spinner small" })); return; }
  if (data.error || !data.groups.length) { put(box, head, h("p", { class: "pl-none" }, data.error || tr("src.noneShort"))); return; }
  const list = h("div", { class: "pl-eps" });
  const w = fmtWant();
  const keepStream = (s) => fmtMatch(streamFacts(s), w) || sameStream(s, c.stream);
  const counts = new Map(data.groups.map((g) => [g.addon, g.streams.filter(keepStream).length]));
  const only = sourceFilter("srcfilter", [...counts.keys()]);
  const pool = data.groups.filter((g) => !only || g.addon === only).flatMap((g) => g.streams.map(streamFacts));
  const fmt = fmtChips(pool, () => renderMenu(), "pl-mini");
  for (const g of data.groups) {
    if (only && g.addon !== only) continue;
    const streams = g.streams.filter(keepStream);
    if (!streams.length) continue;
    list.append(h("div", { class: "pl-src-group" }, g.addon));
    for (const s of streams) {
      const q = quality(s);
      const on = sameStream(s, c.stream);
      const meta = [q.size, q.seeds ? `${q.seeds} seed` : "", s.infoHash ? "Torrent" : ""].filter(Boolean).join(" · ");
      const seen = on ? "" : srcTimeText(c.vid, s, g.addon);
      list.append(h("button", { class: `pl-src ${on ? "on" : ""}`, tabindex: "-1", disabled: (s.externalUrl && !s.url && !s.infoHash) || null, onclick: () => switchSource(s, g.addon) },
        h("div", { class: "pl-src-name" }, q.tags.map(([t, solid]) => h("span", { class: `badge ${solid ? "solid" : ""}` }, t)), h("span", {}, (s.name || g.addon).replace(/\n/g, " "))),
        h("small", {}, on ? `${tr("src.playing")}${meta ? " · " + meta : ""}` : meta || (s.title || s.description || "").split("\n")[0]),
        seen ? h("small", { class: "s-seen" }, seen) : null));
    }
  }
  if (!list.childElementCount && !data.pending) list.append(h("p", { class: "pl-none" }, tr("src.fmtNone")));
  if (data.pending) list.append(h("div", { class: "spinner small" }));
  const keep = box.querySelector(".pl-eps")?.scrollTop;
  put(box, head, h("p", { class: "pl-note" }, tr("src.switchHint")), filterChips("srcfilter", counts), fmt.length ? h("div", { class: "pl-seasons pl-filter" }, ...fmt) : null, list);
  if (keep != null) list.scrollTop = keep;
  else requestAnimationFrame(() => list.querySelector(".pl-src.on")?.scrollIntoView({ block: "center" }));
}

function renderStats(box) {
  box.className = "pl-menu narrow pl-stats";
  const rows = h("div", { class: "pl-stats-rows" }, h("div", { class: "spinner small" }));
  put(box, h("h4", {}, tr("pl.stats")), rows, h("p", { class: "pl-note" }, tr("pl.statsNote")));
  const num = (v) => (v == null || v === "" ? null : Number(v));
  const paint = (v) => {
    const fps = num(v["estimated-vf-fps"]);
    const hw = v["hwdec-current"];
    const speed = num(v["cache-speed"]);
    const ahead = num(v["demuxer-cache-duration"]);
    const rate = num(v["video-bitrate"]);
    const line = (label, value, bad) => h("div", { class: `pl-stat ${bad ? "bad" : ""}` }, h("span", {}, label), h("b", {}, value ?? "—"));
    put(rows,
      line(tr("pl.statDecoder"), !hw || hw === "no" ? tr("pl.statSoftware") : `${tr("pl.statHardware")} (${hw})`, !hw || hw === "no"),
      line(tr("pl.statVideo"), [v["video-codec"]?.split(" ")[0], v.width && v.height ? `${v.width}×${v.height}` : "", fps ? `${fps.toFixed(1)} fps` : "", v["video-params/pixelformat"]].filter(Boolean).join(" · ")),
      line(tr("pl.statDrops"), `${num(v["frame-drop-count"]) || 0} / ${num(v["decoder-frame-drop-count"]) || 0} / ${num(v["vo-delayed-frame-count"]) || 0}`, (num(v["frame-drop-count"]) || 0) + (num(v["decoder-frame-drop-count"]) || 0) > 10),
      line(tr("pl.statAhead"), ahead == null ? null : `${ahead.toFixed(1)} s`, ahead != null && ahead < 5),
      line(tr("pl.statSpeed"), speed == null ? null : `${(speed / 1e6).toFixed(2)} MB/s${rate ? ` · ${tr("pl.statNeeds", { v: (rate / 8e6).toFixed(2) })}` : ""}`, speed != null && rate && ahead != null && ahead < 30 && speed * 8 < rate * 1.2),
      line(tr("pl.statStalls"), String(pl.stalls?.session === pl.session ? pl.stalls.n : 0), (pl.stalls?.session === pl.session ? pl.stalls.n : 0) > 0),
      line(tr("pl.statOutput"), [v["current-vo"], v["file-format"]].filter(Boolean).join(" · ")));
  };
  const tick = () => {
    if (pl.menu !== "stats" || !pl.open) { clearInterval(pl.statsTimer); pl.statsTimer = null; return; }
    call("player_stats").then(paint, (e) => put(rows, h("p", { class: "pl-none" }, errText(e))));
  };
  clearInterval(pl.statsTimer);
  pl.statsTimer = setInterval(tick, 1000);
  tick();
}

function fillMenu(box) {
  if (pl.menu === "episodes") { renderEpisodes(box); return; }
  if (pl.menu === "sources" && roomGuest()) { toggleMenu(null); return; }
  if (pl.menu === "sources") { if (isTvCtx() && tvState.list.length > 1) renderChannels(box); else renderSources(box); return; }
  if (pl.menu === "fullscreen") {
    box.className = "pl-menu narrow";
    put(box, h("h4", {}, tr("pl.fsTitle")),
      h("p", { class: "pl-note" }, STANDALONE
        ? tr("pl.iosStandalone")
        : tr("pl.iosSafari")),
      menuItem(tr("pl.iosNative"), false, nativeFullscreen, tr("pl.iosNativeNote")));
    return;
  }
  if (pl.menu === "more") {
    const ui = pl.ui;
    const item = (icon, label, onclick, note) => h("button", { class: "pl-item pl-more-item", tabindex: "-1", onclick }, h("i", { html: ICON[icon] }), h("span", {}, label), note ? h("small", {}, note) : null);
    const leave = (fn) => () => { toggleMenu(null); fn(); };
    const members = inRoom() ? String(room.members.length || 1) : "";
    box.className = "pl-menu narrow pl-more";
    put(box, h("h4", {}, tr("pl.more")),
      ui.speed.hidden ? null : item("speed", `${tr("pl.speed")} (${ui.speedVal.textContent})`, () => toggleMenu("speed")),
      item("people", tr("nav.togetherShort"), leave(roomMenu), members ? tr("room.badgeHost", { code: room.code, n: members }) : ""),
      ui.src.hidden ? null : item("source", tr("pl.src"), () => toggleMenu("sources")),
      castOk() ? item("cast", tr("cast.button"), leave(castPick)) : null,
      TAURI ? item("info", tr("pl.stats"), () => toggleMenu("stats")) : null);
    return;
  }
  if (pl.menu === "stats") { renderStats(box); return; }
  if (pl.menu === "speed") {
    const cur = pl.s.speed || 1;
    box.className = "pl-menu narrow";
    put(box, h("h4", {}, tr("pl.speedTitle")),
      ...SPEEDS.map((v) => menuItem(v === 1 ? tr("pl.normal") : `${v}×`, Math.abs(cur - v) < 0.01, () => setSpeed(v))));
    return;
  }
  box.className = "pl-menu tracks";
  if (roomGuest()) {
    const found = (type) => pl.tracks.find((t) => t.type === type && t.selected);
    const on = (type) => { const t = found(type); return t && (t.title || langName(t.lang)) ? { ...t, label: t.title || langName(t.lang) } : t; };
    const sub = on("sub");
    const audio = on("audio");
    box.className = "pl-menu narrow";
    put(box, h("div", { class: "pl-col" }, h("h4", {}, tr("pl.subsAudio")),
      h("p", { class: "pl-note" }, tr("room.tracksFollow", { name: roomHostName() })),
      h("p", { class: "pl-note" }, tr("room.trackSub", { name: sub ? sub.label || trackLabel(sub) : tr("set.subsOff") }) + (audio ? " · " + tr("room.trackAudio", { name: audio.label || trackLabel(audio) }) : "") + (room.tracks?.delay ? " · " + tr("room.trackDelay", { v: delayText(room.tracks.delay) }) : "")),
      subStylePanel()));
    return;
  }
  const audio = pl.tracks.filter((t) => t.type === "audio");
  const subs = pl.tracks.filter((t) => t.type === "sub");
  const sid = pl.s.sid;
  const audioCol = h("div", { class: "pl-col" }, h("h4", {}, tr("trk.audio")),
    audio.length ? audio.map((t) => menuItem(trackLabel(t), t.selected, () => { setProp("aid", t.id); })) : h("p", { class: "pl-none" }, tr("common.noInfo")));
  pl.ui.delayVal = h("b", {}, delayText(pl.s.subDelay));
  const subCol = h("div", { class: "pl-col" }, h("h4", {}, tr("set.subs")),
    menuItem(tr("set.subsOff"), !sid || sid === "no" || sid === "false", () => chooseSub(null)),
    subs.map((t) => {
      const url = t.external && t.file ? t.file : null;
      if (url) wantSubInfo(url);
      const from = url && Array.isArray(pl.subs) ? pl.subs.find((x) => x.url === url) : null;
      return menuItem(trackLabel(t), t.selected, () => chooseSub(t), url ? [matchNote(url, from)] : null);
    }),
    h("div", { class: "pl-delay" }, h("span", {}, tr("sub.delay")),
      h("button", { class: "pl-mini", tabindex: "-1", onclick: () => nudgeDelay(-0.1) }, "−0.1s"),
      pl.ui.delayVal,
      h("button", { class: "pl-mini", tabindex: "-1", onclick: () => nudgeDelay(0.1) }, "+0.1s")),
    subStylePanel());
  const syncing = !!syncState()?.running;
  const syncBtn = pl.syncOk && Array.isArray(pl.subs) && pl.subs.length && pl.s.duration > 0 && syncSource()
    ? h("button", { class: `pl-mini pl-sync ${syncing ? "busy" : ""} ${syncState()?.follow ? "on" : ""}`, tabindex: "-1", disabled: syncing || null, title: tr("sub.syncHint"), onclick: () => toggleSubSync() }, syncing ? h("i", { class: "spinner tiny" }) : null, h("span", {}, syncLabel(syncState())))
    : null;
  const addonCol = h("div", { class: "pl-col" }, h("h4", { class: "pl-col-head" }, h("span", {}, tr("sub.fromAddons")), syncBtn));
  if (pl.subs === "loading") addonCol.append(h("div", { class: "spinner small" }));
  else if (!pl.subs || !pl.subs.length) addonCol.append(h("p", { class: "pl-none" }, tr("sub.none")));
  else {
    const all = addonSubList();
    const counts = countBy(all, subSource);
    const only = sourceFilter("subfilter", [...counts.keys()]);
    const list = only ? all.filter((s) => subSource(s) === only) : all;
    list.forEach((s) => wantSubInfo(s.url));
    const chips = filterChips("subfilter", counts);
    if (chips) addonCol.append(chips);
    addonCol.append(...list.map((s) => {
      const done = pl.added.has(s.url);
      const credit = subCredit(s.url);
      const creditEl = h("small", { class: "pl-credit", "data-url": s.url, hidden: !credit }, credit ? tr("sub.credit", { name: credit }) : "");
      const file = subFileName(s);
      return menuItem(langName(s.lang) || tr("common.unknown"), done, () => chooseAddonSub(s), [matchNote(s.url, s), creditEl, subLabel(s) ? h("small", { class: "pl-label-note" }, subLabel(s)) : null, [releaseSummary(s), s.addon].filter(Boolean).join(" · "), file ? h("small", { class: "pl-file" }, file) : null]);
    }));
  }
  put(box, audioCol, subCol, addonCol);
}

function openPlayer(c) {
  if (!pl.ui) buildPlayer();
  if (!pl.open) { pl.returnFocus = document.activeElement; readBrightness(); }
  else srcTimeSave(true);
  clearTimeout(pl.revealTimer);
  pl.open = true;
  pl.pipPaused = null;
  navSync();
  pl.ctx = c;
  setTimeout(paintCast, 0);
  pl.s = { loaded: false, volume: pl.s.volume ?? 100 };
  pl.tracks = [];
  pl.chapters = [];
  pl.skipped = new Set();
  pl.waitHost = false;
  pl.waitDur = 0;
  introLookup(c);
  pl.subs = null;
  pl.subsJob = null;
  pl.added = new Set();
  setLock(false);
  pl.menu = null;
  pl.epSeason = null;
  pl.drag = null;
  pl.seekUntil = 0;
  pl.reveal = null;
  pl.resetGestures?.();
  const ui = pl.ui;
  const tv = isTvCtx(c) && tvState.list.length > 1;
  const setBtn = (btn, icon, title, label) => {
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.innerHTML = ICON[icon];
    if (TOUCH) btn.append(h("span", { class: "pl-label" }, label));
  };
  setBtn(ui.src, tv ? "tv" : "source", tv ? tr("pl.channels") : tr("pl.sources"), tv ? tr("pl.chShort") : tr("pl.src"));
  setBtn(ui.next, "next", tv ? tr("pl.nextCh") : tr("pl.nextEp"), tv ? tr("pl.nextChShort") : tr("pl.next"));
  const isEp = c.m.type === "series" && c.label;
  ui.title.textContent = c.m.name || "";
  ui.sub.textContent = isEp ? c.label : isTvCtx(c) ? c.m.group || tr("nav.tv") : yearOf(c.m) || "";
  const bg = bgOf(c.m);
  paintLoadingBg(bg);
  ui.root.classList.add("loading");
  ui.root.classList.remove("idle");
  ui.root.hidden = false;
  startStatus();
  renderMenu();
  document.body.classList.add("playing");
  document.body.classList.remove("see-through", "ext-video");
  clearInterval(app.heroTimer);
  paintState();
  wake();
}

function paintLoadingBg(url) {
  const img = pl.ui.bgImg;
  pl.bgWant = url || null;
  pl.ui.bg.classList.remove("has-img");
  if (!url) { img.removeAttribute("src"); return; }
  img.onload = () => { if (pl.bgWant === url && img.naturalWidth) pl.ui.bg.classList.add("has-img"); };
  img.src = url;
  if (img.complete && img.naturalWidth) pl.ui.bg.classList.add("has-img");
}

function closePlayer(stop = true) {
  if (!pl.open) return false;
  if (stop && roomGuest()) {
    if (!room.asking) {
      room.asking = true;
      roomLeavePrompt().then((leave) => {
        room.asking = false;
        if (!leave) return;
        roomStop(false);
        toast(tr("room.left"));
        closePlayer();
      });
    }
    return false;
  }
  if (pl.mini && MINI_CLASS === "mini") setMini(false);
  pl.open = false;
  navSync();
  pl.session++;
  clearTimeout(pl.hideTimer);
  clearTimeout(pl.revealTimer);
  pl.resetGestures?.();
  srcTimeSave(true);
  restoreBrightness();
  if (stop || pl.held) call("player_stop").catch(() => {});
  pl.held = false;
  if (pl.fs) { call("player_fullscreen", { on: false }).catch(() => {}); pl.fs = false; pl.ui.fs.innerHTML = ICON.full; }
  pl.menu = null;
  pl.ui.root.hidden = true;
  document.body.classList.remove("playing", "see-through", "ext-video");
  pl.returnFocus?.focus?.({ preventScroll: true });
  if (room.host) hostWatch();
  paintCast();
  offerUpdate();
  return true;
}

async function startPlayback(m, vid, label, stream, start, addon) {
  if (roomGuest() && (!sameMedia({ m, vid }, room.media) || (pl.open && !pl.waitHost && sameMedia(pl.ctx, room.media)))) { roomLocked(); return; }
  const ctx = (session) => ({ id: m.id, kind: m.type, name: m.name, title: m.type === "series" && label ? `${m.name} · ${label}` : m.name, poster: m.poster || null, video: vid, start: Math.floor(start || 0), session });
  const yt = !stream.url && !stream.infoHash ? (YT_ID.test(stream.ytId || "") ? stream.ytId : ytFromUrl(stream.externalUrl)) : "";
  if (yt) {
    closeSheet();
    openTrailer([{ id: yt, title: String(stream.title || stream.name || "").split("\n")[0].trim() }], m.name);
    return;
  }
  if ((stream.externalUrl || (!TAURI && stream.ytId)) && !stream.url && !stream.infoHash) {
    try { await call("play", { stream, ctx: ctx(0) }); closeSheet(); } catch (e) { toast(e, true); }
    return;
  }
  closeSheet();
  const session = ++pl.session;
  openPlayer({ m, vid, label, stream, addon });
  if (room.host) { room.hostPos = (start || 0) / 1000; roomShareMedia(room.hostPos); }
  if (TOUCH && !pl.fs) {
    call("player_fullscreen", { on: true }).then((on) => { pl.fs = on; pl.ui.fs.innerHTML = on ? ICON.unfull : ICON.full; }).catch(() => {});
  }
  try {
    await call("play", { stream, ctx: ctx(session) });
    if (pl.session === session) { pl.held = false; applySubStyle(); }
  } catch (e) {
    if (pl.session === session) closePlayer(false);
    toast(e, true);
  }
}

const ROOM_API = document.querySelector('meta[name="wistv-room-api"]')?.content || "https://film.wis237.online/api/room/";
const ROOM_WS = ROOM_API.replace(/^http/, "ws");
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const ROOM_REACTIONS = ["❤️", "😂", "😮", "😢", "👏", "🔥"];
const CHAT_EMOJI = ["😀", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤩", "🥳", "😉", "😏", "🤔", "🤨", "😐", "🙄", "😴", "🥱", "😮", "😱", "😳", "🥺", "😢", "😭", "😤", "😡", "🤬", "🤯", "😬", "🤐", "🤫", "🤭", "👍", "👎", "👏", "🙌", "🙏", "💪", "👀", "✌️", "❤️", "💔", "🔥", "💯", "🎉", "🍿", "🎬", "⭐"];
const roomReactList = (list) => (Array.isArray(list) && list.length && list.length <= 40 && list.every((e) => typeof e === "string" && e.length > 0 && e.length <= 8) ? list : ROOM_REACTIONS);
const roomPwOk = (pw) => typeof pw === "string" && [...pw].length >= 4 && [...pw].length <= 32 && !/[\u0000-\u001f\u007f]/.test(pw);
const ROOM_HOLD_MS = 30000;
const ROOM_BEAT_MS = 15000;
const ROOM_SITE = !TAURI && /^https?:$/.test(location.protocol) ? location.origin + location.pathname : "https://film.wis237.online/";
const randomId = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

const room = {
  code: null, key: null, host: false, me: randomId(12), name: "", ws: null, online: false, leaving: false, tries: 0,
  retryTimer: null, pingTimer: null, syncTimer: null, members: [], hostOnline: true, media: null, play: null, offset: 0, rtt: Infinity,
  chat: [], unread: 0, hold: null, skip: new Set(), sent: null, hostPos: 0, bufSince: null, waiting: false, waitSince: null,
  rateSet: null, cool: { seek: 0, pause: 0, track: 0 }, joining: null, lastError: "", panel: null, feed: null, pill: null,
  tracks: null, tracksSent: null, subTried: {}, reactions: ROOM_REACTIONS, pw: null, pwNext: null, locked: false, secretWanted: null, pwAsk: null,
};

const inRoom = () => !!room.code;
const roomGuest = () => inRoom() && !room.host;
const serverNow = () => Date.now() + room.offset;
const roomPos = (p) => (p.paused ? p.pos : p.pos + (Math.max(0, serverNow() - p.at) / 1000) * p.rate);
const roomInvite = () => (TAURI ? `${ROOM_SITE}join/${room.code}` : `${ROOM_SITE}?room=${room.code}`);

function roomCodeFromLink(link) {
  let u;
  try { u = new URL(String(link)); } catch (e) { return null; }
  let code = null;
  if (u.protocol === "wistv:") {
    const parts = `${u.host}${u.pathname}`.split("/").filter(Boolean);
    if (parts[0] === "room") code = parts[1];
  } else if (u.protocol === "https:" && u.host === "film.wis237.online") {
    code = /^\/join\/([^/]+)\/?$/.exec(u.pathname)?.[1] ?? u.searchParams.get("room");
  }
  code = String(code || "").trim().toUpperCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

const roomFromLinks = (links) => (Array.isArray(links) ? links : []).map(roomCodeFromLink).find(Boolean) || null;

let roomLinkSeen = { code: null, at: 0 };

function roomLinkFresh(code) {
  if (!code) return false;
  const now = Date.now();
  if (roomLinkSeen.code === code && now - roomLinkSeen.at < 5000) return false;
  roomLinkSeen = { code, at: now };
  return true;
}

async function openRoomLinks(links) {
  const pairing = linkFromLinks(links);
  if (pairing) {
    if (!roomLinkFresh(`link:${pairing}`)) return;
    await startedUp;
    while (profileGate) await profileGate;
    linkApprove(pairing);
    return;
  }
  const code = roomFromLinks(links);
  if (!roomLinkFresh(code)) return;
  await startedUp;
  while (profileGate) await profileGate;
  if (!app.user && !app.guest) { app.guest = true; loadPrefs(); await boot(); }
  for (const d of $$(".layer.room-dialog")) d._back?.();
  joinRoom(code);
}
const roomHostName = () => room.members.find((m) => m.host)?.name || tr("room.host");
const roomColor = (id) => PROFILE_COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % PROFILE_COLORS.length];
const sameMedia = (c, md) => !!c && !!md && c.m.id === md.id && c.vid === md.vid;
const canHostRoom = () => !!app.user && pl.open && !!pl.ctx && !String(pl.ctx.vid).startsWith("local:");

const ROOM_PROTO = 2;
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { const v = String(s); return Uint8Array.from(atob(v.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((v.length + 3) % 4)), (c) => c.charCodeAt(0)); };

async function roomHkdf(bits, info, usage) {
  const base = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: room.salt || new Uint8Array(0), info: new TextEncoder().encode(info) }, base, { name: "AES-GCM", length: 256 }, false, usage);
}

async function roomBox(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return b64u(out);
}

async function roomUnbox(key, text) {
  const all = unb64u(text);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12)));
}

function roomKeyLoad() {
  try {
    const v = JSON.parse(sessionStorage.getItem("wistv.roomKey"));
    if (v?.code === room.code && typeof v.k === "string") { const k = unb64u(v.k); if (k.length === 32) return k; }
  } catch (e) {}
  return null;
}

function roomKeySet(rk) {
  room.rk = rk;
  room.ck = null;
  try { sessionStorage.setItem("wistv.roomKey", JSON.stringify({ code: room.code, k: b64u(rk) })); } catch (e) {}
  const wait = room.keyWait || [];
  room.keyWait = [];
  for (const f of wait) f(true);
}

function roomKeyEnsure() {
  if (!room.rk) roomKeySet(roomKeyLoad() || crypto.getRandomValues(new Uint8Array(32)));
  return room.rk;
}

async function roomContentKey() {
  const rk = room.rk;
  if (!rk) return null;
  if (!room.ck || room.ckFor !== rk) { room.ck = await roomHkdf(rk, "wistv-room-media", ["encrypt", "decrypt"]); room.ckFor = rk; }
  return room.ck;
}

async function roomKx() {
  if (!room.kx) room.kx = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  return room.kx;
}

async function roomPub() {
  return b64u(await crypto.subtle.exportKey("raw", (await roomKx()).publicKey));
}

async function roomWrapKey(pub) {
  const kx = await roomKx();
  const peer = await crypto.subtle.importKey("raw", unb64u(pub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, kx.privateKey, 256);
  return roomHkdf(bits, "wistv-room-wrap", ["encrypt", "decrypt"]);
}

async function roomAskKey() {
  if (room.host || !room.online || !globalThis.crypto?.subtle) return;
  const t = Date.now();
  if (t - (room.keyAsked || 0) < 3000) return;
  room.keyAsked = t;
  try { roomSend({ t: "keyreq", pub: await roomPub() }); } catch (e) {}
}

async function roomGiveKey(m) {
  if (!room.host || typeof m.pub !== "string" || typeof m.id !== "string") return;
  try {
    const rk = roomKeyEnsure();
    const wrap = await roomWrapKey(m.pub);
    roomSend({ t: "key", to: m.id, pub: await roomPub(), box: await roomBox(wrap, rk) });
  } catch (e) {}
}

async function roomTakeKey(m) {
  if (room.host || typeof m.pub !== "string" || typeof m.box !== "string") return;
  try {
    const rk = await roomUnbox(await roomWrapKey(m.pub), m.box);
    if (rk.length === 32) roomKeySet(rk);
  } catch (e) {}
}

function roomKeyWait(ms) {
  if (room.rk) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok) => { clearTimeout(timer); resolve(ok); };
    const timer = setTimeout(() => { room.keyWait = (room.keyWait || []).filter((f) => f !== done); resolve(false); }, ms);
    (room.keyWait ||= []).push(done);
  });
}

async function roomSeal(obj) {
  roomKeyEnsure();
  return roomBox(await roomContentKey(), new TextEncoder().encode(JSON.stringify(obj)));
}

async function roomOpen(sealed) {
  for (let i = 0; i < 2; i++) {
    if (!room.rk) { roomAskKey(); if (!(await roomKeyWait(10000))) return null; }
    try { return JSON.parse(new TextDecoder().decode(await roomUnbox(await roomContentKey(), sealed))); } catch (e) { room.rk = null; room.ck = null; room.keyAsked = 0; }
  }
  return null;
}

async function roomSealMedia(md) {
  const { url, headers, ...hint } = md.hint || {};
  if (!url && !headers) return { ...md, hint };
  try { return { ...md, hint: { ...hint, sealed: await roomSeal({ url, headers }) } }; } catch (e) { return { ...md, hint }; }
}

async function roomSealTracks(t) {
  if (!t.sub?.url) return t;
  const { url, ...sub } = t.sub;
  try { return { ...t, sub: { ...sub, sealed: await roomSeal({ url }) } }; } catch (e) { return { ...t, sub }; }
}

async function roomOpenMedia(md) {
  const hint = md?.hint;
  if (!hint?.sealed) return md;
  const v = await roomOpen(hint.sealed);
  const { sealed, ...rest } = hint;
  if (!v) return { ...md, hint: rest };
  return { ...md, hint: { ...rest, url: typeof v.url === "string" ? v.url : undefined, headers: v.headers && typeof v.headers === "object" && !Array.isArray(v.headers) ? v.headers : undefined } };
}

async function roomOpenTracks(t) {
  if (!t?.sub?.sealed) return t;
  const v = await roomOpen(t.sub.sealed);
  const { sealed, ...sub } = t.sub;
  const url = v ? subUrlSafe(v.url) : null;
  return { ...t, sub: url ? { ...sub, url } : sub };
}

async function roomAccept(m) {
  const seq = (room.mediaSeq = (room.mediaSeq || 0) + 1);
  const ts = (room.trackSeq = (room.trackSeq || 0) + 1);
  room.media = m.media || null;
  room.play = m.play || null;
  room.tracks = null;
  const [md, tracks] = await Promise.all([roomOpenMedia(m.media || null), roomOpenTracks(m.tracks || null)]);
  if (seq !== room.mediaSeq || !room.code || room.host) return;
  room.media = md;
  if (ts === room.trackSeq) room.tracks = tracks;
  roomFollowMedia();
  paintRoom();
}

async function roomAcceptTracks(t) {
  const ts = (room.trackSeq = (room.trackSeq || 0) + 1);
  const tracks = await roomOpenTracks(t || null);
  if (ts !== room.trackSeq || !room.code || room.host) return;
  room.tracks = tracks;
  room.cool.track = 0;
  roomSync();
  if (pl.menu === "tracks") renderMenu();
}

function roomSend(msg) {
  const ws = room.ws;
  if (!ws || ws.readyState !== 1) return false;
  try { ws.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
}

function roomLocked() {
  if (!roomGuest()) return false;
  toast(tr("room.locked", { name: roomHostName() }));
  return true;
}

function roomSave() {
  if (!room.code) return;
  try { sessionStorage.setItem("wistv.room", JSON.stringify({ code: room.code, key: room.key, name: room.name, pw: room.pw })); } catch (e) {}
}

function roomStart({ code, key, name, pw }) {
  roomStop(false);
  Object.assign(room, {
    code, key: key || null, host: !!key, name, online: false, leaving: false, tries: 0, members: [], hostOnline: true, media: null, play: null,
    offset: 0, rtt: Infinity, chat: [], unread: 0, hold: null, skip: new Set(), sent: null, bufSince: null, waiting: false, waitSince: null,
    rateSet: null, cool: { seek: 0, pause: 0, track: 0 }, joining: null, lastError: "", tracks: null, tracksSent: null, subTried: {}, subFell: null, reactions: ROOM_REACTIONS,
    pw: roomPwOk(pw) ? pw : null, pwNext: null, locked: false, secretWanted: null, rk: null, ck: null, kx: null, salt: null, keyAsked: 0,
  });
  roomSave();
  roomConnect();
  room.syncTimer = setInterval(roomTick, 500);
  paintRoom();
}

function roomStop(close) {
  if (!room.code) return;
  const kick = pl.open && !!pl.ctx?.stream?.fromRoom;
  room.leaving = true;
  if (close && room.host) roomSend({ t: "close" });
  const ws = room.ws;
  room.ws = null;
  try { ws?.close(1000, "leave"); } catch (e) {}
  clearTimeout(room.retryTimer);
  clearInterval(room.pingTimer);
  clearInterval(room.syncTimer);
  if (!room.host && pl.open && room.rateSet != null && room.rateSet !== 1) setProp("speed", 1);
  Object.assign(room, { code: null, key: null, host: false, online: false, members: [], media: null, play: null, hold: null, rateSet: null, joining: null, waiting: false, unread: 0, tracks: null, tracksSent: null, subTried: {}, subFell: null, pw: null, pwNext: null, locked: false, secretWanted: null, rk: null, ck: null, kx: null, salt: null, keyAsked: 0 });
  try { sessionStorage.removeItem("wistv.room"); sessionStorage.removeItem("wistv.roomKey"); } catch (e) {}
  room.pwAsk?._close?.();
  room.panel?._close?.();
  paintRoom();
  if (kick) closePlayer();
}

function roomConnect() {
  clearTimeout(room.retryTimer);
  const q = new URLSearchParams({ id: room.me, name: room.name, v: String(ROOM_PROTO) });
  if (room.key) q.set("key", room.key);
  let ws;
  try { ws = new WebSocket(`${ROOM_WS}${room.code}/ws?${q}`); } catch (e) { roomRetry(); return; }
  room.ws = ws;
  ws.onopen = () => {
    if (room.ws !== ws) return;
    room.tries = 0;
    room.rtt = Infinity;
    [0, 400, 900].forEach((d) => setTimeout(() => { if (room.ws === ws) roomSend({ t: "ping", c: Date.now() }); }, d));
    clearInterval(room.pingTimer);
    room.pingTimer = setInterval(() => roomSend({ t: "ping", c: Date.now() }), 15000);
  };
  ws.onmessage = (e) => {
    if (room.ws !== ws) return;
    let m;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m && typeof m === "object") roomMessage(m);
  };
  ws.onclose = (e) => {
    if (room.ws !== ws) return;
    room.ws = null;
    room.online = false;
    clearInterval(room.pingTimer);
    if (room.leaving || !room.code) return;
    if (e.code === 4001) { roomStop(false); toast(tr("room.otherWindow")); return; }
    if (e.code >= 4400 && e.code < 4500) { const why = room.lastError || tr("room.closed"); roomStop(false); toast(why, true); return; }
    roomRetry();
    paintRoom();
  };
}

function roomRetry() {
  room.tries++;
  if (room.tries > 12) { roomStop(false); toast(tr("room.lost"), true); return; }
  room.retryTimer = setTimeout(() => { if (room.code && !room.ws) roomConnect(); }, Math.min(15000, 1000 * 2 ** Math.min(room.tries - 1, 4)));
}

function roomMessage(m) {
  if (m.t === "pong") {
    const now = Date.now();
    const rtt = now - m.c;
    if (rtt >= 0 && rtt <= room.rtt + 40) { room.rtt = Math.min(room.rtt, rtt); room.offset = m.s - (m.c + now) / 2; }
    return;
  }
  if (m.t === "error") { room.lastError = serverText(m); return; }
  if (m.t === "closed") {
    const why = serverText(m) || tr("room.closed");
    const host = room.host;
    roomStop(false);
    if (!host) toast(why);
    return;
  }
  if (m.t === "chat") { roomChat(m); return; }
  if (m.t === "keyreq") { roomGiveKey(m); return; }
  if (m.t === "key") { roomTakeKey(m); return; }
  if (m.t === "react") { roomReact(m); return; }
  if (m.t === "auth") { roomAuth(m); return; }
  if (m.t === "secret") {
    room.locked = !!m.on;
    if (room.host) {
      const wanted = room.pwNext;
      room.pwNext = null;
      room.pw = room.locked ? wanted || room.pw : null;
      roomSave();
      if (wanted || !room.locked) toast(room.locked ? tr("room.pwSaved") : tr("room.pwRemoved"));
    }
  } else if (m.t === "welcome") {
    room.online = true;
    room.pwAsk?._close?.();
    room.locked = !!m.locked;
    room.canHand = !!m.handover;
    room.reactions = roomReactList(m.reactions);
    if (room.host && room.secretWanted) {
      room.pwNext = room.secretWanted;
      room.secretWanted = null;
      roomSend({ t: "secret", pw: room.pwNext });
    }
    if (room.rtt === Infinity) room.offset = m.now - Date.now();
    room.members = Array.isArray(m.members) ? m.members : [];
    room.hostOnline = !!m.hostOnline;
    try { room.salt = typeof m.salt === "string" ? unb64u(m.salt) : null; } catch (e) { room.salt = null; }
    room.ck = null;
    if (!room.rk) room.rk = roomKeyLoad();
    if (room.host) roomKeyEnsure();
    else if (!room.rk) roomAskKey();
    if (room.host) {
      room.sent = null;
      room.tracksSent = null;
      if (!pl.open && m.play) room.hostPos = roomPos(m.play);
      if (pl.open && !sameMedia(pl.ctx, m.media)) roomShareMedia();
      else roomBeat(false);
    } else {
      roomAccept(m);
    }
  } else if (m.t === "members") {
    room.members = Array.isArray(m.members) ? m.members : [];
    room.hostOnline = !!m.hostOnline;
    if (room.host) roomHoldCheck();
    else if (room.hostOnline && !room.rk) roomAskKey();
  } else if (m.t === "host") {
    roomBecome(m);
  } else if (m.t === "handover") {
    if (!m.ok) toast(serverText(m) || tr("room.reconnecting"), true);
    return;
  } else if (m.t === "media" && !room.host) {
    roomAccept(m);
  } else if (m.t === "tracks" && !room.host) {
    roomAcceptTracks(m.tracks);
    return;
  } else if (m.t === "play" && !room.host) {
    room.play = m.play || null;
    roomSync();
  } else return;
  paintRoom();
}

function roomBecome(m) {
  const key = typeof m.key === "string" && m.key ? m.key : null;
  if (key) {
    Object.assign(room, { key, host: true, hold: null, skip: new Set(), sent: null, tracksSent: null, waiting: false, waitSince: null, joining: null, pwNext: null, secretWanted: null });
    roomKeyEnsure();
    if (pl.open && room.rateSet != null && room.rateSet !== 1) setProp("speed", 1);
    room.rateSet = null;
    roomSave();
    toast(tr("room.nowHost", { name: m.by || roomHostName() }));
    if (pl.open && pl.waitHost) closePlayer(false);
    else if (pl.open && sameMedia(pl.ctx, room.media)) { paintState(); roomBeat(false); }
    else if (room.media) roomFollowMedia(true);
    return;
  }
  Object.assign(room, { key: null, host: false, hold: null, pwNext: null, secretWanted: null, sent: null, tracksSent: null, joining: null, cool: { seek: 0, pause: 0, track: 0 } });
  room.media = m.media || null;
  room.play = m.play || null;
  room.tracks = null;
  roomSave();
  toast(tr("room.handed", { name: m.to || roomHostName() }));
  if (pl.open) { if (pl.menu === "sources" || pl.menu === "episodes") toggleMenu(null); paintState(); }
  roomAccept(m);
}

function roomHandover(m) {
  if (!room.host) return;
  const done = () => box.remove();
  const box = layer("edit room-dialog", done);
  box._back = done;
  put(box, h("div", { class: "pf-card" },
    h("h2", {}, tr("room.handAsk", { name: m.name })),
    h("p", { class: "hint" }, tr("room.handHint", { name: m.name })),
    h("div", { class: "pf-row end" },
      h("button", { class: "btn focusable", onclick: done }, tr("common.cancel")),
      h("button", { class: "btn primary focusable", onclick: () => { done(); if (!room.host || !roomSend({ t: "handover", to: m.id })) toast(tr("room.reconnecting"), true); } }, tr("room.handOk")))));
  $(".btn.primary", box).focus({ preventScroll: true });
}

async function roomAuth(m) {
  const ws = room.ws;
  const code = room.code;
  if (!m.wrong && room.pw) { roomSend({ t: "auth", pw: room.pw }); return; }
  room.pw = null;
  roomSave();
  room.pwAsk?._close?.();
  const left = Number.isInteger(m.left) && m.left > 0 ? m.left : 0;
  const pw = await roomPwDialog({
    title: tr("room.pwAskTitle"), hint: tr("room.pwAskHint", { code }), action: tr("room.pwEnter"),
    msg: m.wrong ? tr("room.pwWrong", { n: left }) : "", ask: true,
  });
  if (room.code !== code) return;
  if (pw == null) { roomStop(false); toast(tr("room.left")); return; }
  if (room.ws !== ws || !room.ws) return;
  room.pw = pw;
  roomSave();
  roomSend({ t: "auth", pw });
}

function roomPwDialog({ title, hint, msg = "", value = "", action, ask = false }) {
  return new Promise((resolve) => {
    let over = false;
    const done = (v) => { if (over) return; over = true; box.remove(); if (room.pwAsk === box) room.pwAsk = null; resolve(v); };
    const box = layer("edit room-dialog", () => done(null));
    box._close = () => done(null);
    if (ask) room.pwAsk = box;
    const input = h("input", { class: "pf-input focusable", maxlength: "32", placeholder: tr("room.pwPh"), value, autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "go" });
    const note = h("p", { class: `pin-msg${msg ? " bad" : ""}` }, msg);
    const submit = () => {
      const pw = input.value;
      if (!roomPwOk(pw)) { note.textContent = tr("room.pwBad"); note.classList.add("bad"); input.focus(); return; }
      done(pw);
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
    put(box, h("div", { class: "pf-card" },
      h("h2", {}, title),
      hint ? h("p", { class: "hint" }, hint) : null,
      h("label", { class: "pf-label" }, tr("room.pw")), input, note,
      h("div", { class: "pf-row end" },
        h("button", { class: "btn focusable", onclick: () => done(null) }, ask ? tr("room.leave") : tr("common.cancel")),
        h("button", { class: "btn primary focusable", onclick: submit }, action))));
    (TOUCH ? $(".btn.primary", box) : input).focus({ preventScroll: true });
  });
}

async function roomSetSecret() {
  if (!room.host) return;
  const pw = await roomPwDialog({ title: tr("room.pwSetTitle"), hint: tr("room.pwSetHint"), value: room.pw || "", action: tr("common.save") });
  if (pw == null || !room.host) return;
  room.pwNext = pw;
  if (!roomSend({ t: "secret", pw })) { room.pwNext = null; toast(tr("room.reconnecting"), true); }
}

function roomDropSecret() {
  if (!room.host) return;
  room.pwNext = null;
  if (!roomSend({ t: "secret", pw: null })) toast(tr("room.reconnecting"), true);
}

function roomMediaOf(c, start) {
  const s = c.stream || {};
  const bh = s.behaviorHints || {};
  return {
    id: c.m.id, type: c.m.type, vid: c.vid, name: c.m.name || "", label: c.label && c.label !== c.m.name ? c.label : "", poster: c.m.poster, background: c.m.background, start: Math.max(0, start || 0),
    hint: {
      infoHash: s.infoHash, fileIdx: s.fileIdx, sources: s.sources, filename: bh.filename, bingeGroup: bh.bingeGroup, addon: c.addon, name: s.name, ytId: s.ytId,
      url: s.url, headers: bh.proxyHeaders?.request, notWebReady: bh.notWebReady,
    },
  };
}

async function roomShareMedia(start) {
  if (!room.host || !room.online || !pl.open || !pl.ctx || String(pl.ctx.vid).startsWith("local:")) return;
  const at = start ?? curTime();
  room.hostPos = at;
  const seq = (room.shareSeq = (room.shareSeq || 0) + 1);
  const media = await roomSealMedia(roomMediaOf(pl.ctx, at));
  if (seq !== room.shareSeq || !room.host) return;
  if (roomSend({ t: "media", media })) { room.sent = null; room.tracksSent = null; roomBeat(false); }
}

function subUrlSafe(u) {
  const v = String(u || "").trim().replace(/[\s"<>\\]/g, (c) => encodeURIComponent(c));
  return /^https?:\/\/./.test(v) && v.length <= 2000 ? v : null;
}

function trackPick(type) {
  const list = pl.tracks.filter((t) => t.type === type);
  const on = list.find((t) => t.selected);
  if (!on) return type === "sub" ? { off: true } : null;
  if (on.external) {
    const url = subUrlSafe(on.file);
    return url ? { url, lang: on.lang || "", title: on.title || "" } : { lang: on.lang || "", title: on.title || "" };
  }
  return { lang: on.lang || "", title: on.title || "", idx: list.filter((t) => !t.external).indexOf(on) };
}

function hostShareTracks() {
  if (!pl.open || !pl.ctx || !pl.s.loaded || !pl.tracks.length) return;
  const tracks = { sub: trackPick("sub"), audio: trackPick("audio"), delay: Math.round((pl.s.subDelay || 0) * 10) / 10 };
  const sig = `${pl.ctx.vid}|${JSON.stringify(tracks)}`;
  if (sig === room.tracksSent) return;
  room.tracksSent = sig;
  roomSealTracks(tracks).then((sealed) => { if (room.tracksSent === sig && !roomSend({ t: "tracks", ...sealed })) room.tracksSent = null; });
}

function matchTrack(list, want) {
  const inner = list.filter((t) => !t.external);
  const same = (t) => (t.lang || "") === (want.lang || "") && (t.title || "") === (want.title || "");
  const at = Number.isInteger(want.idx) ? inner[want.idx] : null;
  if (at && same(at)) return at;
  return inner.find(same) || (want.lang && inner.find((t) => sameLang(t.lang, want.lang))) || at || null;
}

function pickSubTrack(x) {
  if (x.selected) return false;
  quietSet("sid", x.id);
  return true;
}

function guestSubFallback(w, key, t, list) {
  if (!w.lang) return false;
  if (!Array.isArray(pl.subs)) { loadAddonSubs(); return false; }
  const inner = list.find((x) => !x.external && sameLang(x.lang, w.lang));
  const alt = pl.subs.find((x) => x.url !== w.url && sameLang(x.lang, w.lang));
  room.subFell = { key, at: t, id: null, url: null };
  if (inner && (w.url || !alt)) room.subFell.id = inner.id;
  else if (alt) room.subFell.url = alt.url;
  else return false;
  toast(tr("room.subFallback", { lang: langName(w.lang) || w.lang }));
  if (room.subFell.id != null) return pickSubTrack(inner);
  const have = list.find((x) => x.external && x.file === alt.url);
  if (have) return pickSubTrack(have);
  addAddonSub(alt, true);
  return true;
}

function guestSub(w, t) {
  const list = pl.tracks.filter((x) => x.type === "sub");
  if (w.off) {
    if (!list.some((x) => x.selected)) return false;
    quietSet("sid", "no");
    return true;
  }
  const key = `${room.tracks.vid}|${w.url || ""}|${w.lang || ""}|${w.title || ""}|${w.idx ?? ""}`;
  const tried = w.url ? room.subTried[w.url] : null;
  const mine = w.url && list.find((x) => x.external && (x.file === w.url || (!!tried && x.title === tried.title && !tried.ids.includes(x.id))));
  if (mine) return pickSubTrack(mine);
  const fell = room.subFell?.key === key ? room.subFell : null;
  if (fell) {
    const x = fell.id != null ? list.find((y) => y.id === fell.id) : fell.url ? list.find((y) => y.external && y.file === fell.url) : null;
    return x ? pickSubTrack(x) : false;
  }
  if (w.url) {
    if (!tried || (tried.n < 2 && t - tried.at >= 4000)) {
      const title = w.title || langName(w.lang) || tr("set.subs");
      room.subTried[w.url] = { at: t, n: (tried?.n || 0) + 1, title, ids: list.filter((x) => x.external).map((x) => x.id) };
      pl.added.add(w.url);
      loadAddonSubs();
      call("player_command", { args: ["sub-add", w.url, "select", title, w.lang || ""] }).catch(() => {});
      return true;
    }
    if (t - tried.at < 5000) return false;
    return guestSubFallback(w, key, t, list);
  }
  const hit = matchTrack(list, w);
  if (hit && (!w.lang || !hit.lang || sameLang(hit.lang, w.lang))) return pickSubTrack(hit);
  if (guestSubFallback(w, key, t, list)) return true;
  if (room.subFell?.key === key || !hit) return false;
  return pickSubTrack(hit);
}

function guestTracks() {
  const want = room.tracks;
  if (!want || want.vid !== room.media?.vid || !pl.s.loaded || Date.now() < room.cool.track) return;
  const t = Date.now();
  const pick = (prop, type, w) => {
    if (!w) return false;
    const list = pl.tracks.filter((x) => x.type === type);
    const on = list.find((x) => x.selected);
    if (w.off) { if (!on) return false; quietSet(prop, "no"); return true; }
    if (w.url) {
      const have = list.find((x) => x.external && x.file === w.url);
      if (have) { if (have.selected) return false; quietSet(prop, have.id); return true; }
      if (t - (room.subTried[w.url] || 0) < 10000) return false;
      room.subTried[w.url] = t;
      pl.added.add(w.url);
      call("player_command", { args: ["sub-add", w.url, "select", w.title || langName(w.lang) || tr("set.subs"), w.lang || ""] }).catch(() => {});
      return true;
    }
    const hit = matchTrack(list, w);
    if (!hit || hit.selected) return false;
    quietSet(prop, hit.id);
    return true;
  };
  let moved = !!want.sub && guestSub(want.sub, t);
  moved = pick("aid", "audio", want.audio) || moved;
  const delay = want.delay || 0;
  if (Math.abs((pl.s.subDelay || 0) - delay) > 0.05) { quietSet("sub-delay", delay); pl.s.subDelay = delay; moved = true; }
  if (moved) room.cool.track = t + 1500;
}

function hostPlayState() {
  const s = pl.s;
  const live = pl.open && !!s.loaded;
  const t = Date.now();
  if (live && s.buffering) { if (room.bufSince == null) room.bufSince = t; } else room.bufSince = null;
  if (live) room.hostPos = s.time || 0;
  const stalled = room.bufSince != null && t - room.bufSince > 700;
  return { paused: !live || !!s.paused || stalled, hold: !!room.hold, pos: room.hostPos || 0, rate: s.speed || 1 };
}

function roomBeat(beat) {
  if (!room.host || !room.online) return;
  const p = hostPlayState();
  if (roomSend({ t: "play", ...p, beat })) room.sent = { ...p, at: Date.now() };
}

function hostWatch() {
  if (!room.host || !room.online) return;
  hostShareTracks();
  const last = room.sent;
  if (!last) { roomBeat(false); return; }
  const p = hostPlayState();
  const guess = last.paused ? last.pos : last.pos + ((Date.now() - last.at) / 1000) * last.rate;
  if (p.paused !== last.paused || p.hold !== last.hold || Math.abs(p.rate - last.rate) > 0.01 || Math.abs(p.pos - guess) > 1.2) roomBeat(false);
  else if (Date.now() - last.at >= ROOM_BEAT_MS) roomBeat(true);
}

function roomHoldCheck() {
  if (!room.host) return;
  const waiting = room.members.filter((m) => !m.host && m.waiting);
  for (const id of [...room.skip]) if (!waiting.some((m) => m.id === id)) room.skip.delete(id);
  const block = waiting.filter((m) => !room.skip.has(m.id));
  const t = Date.now();
  if (room.hold) {
    if (block.length && t - room.hold.since < ROOM_HOLD_MS && pl.open) {
      const names = block.map((m) => m.name);
      if (names.join("|") !== room.hold.names.join("|")) { room.hold.names = names; paintRoom(); }
      return;
    }
    block.forEach((m) => room.skip.add(m.id));
    room.hold = null;
    if (pl.open && pl.s.paused) cmd("set", "pause", "no");
    paintRoom();
    return;
  }
  if (block.length && pl.open && pl.s.loaded && !pl.s.paused) {
    room.hold = { since: t, names: block.map((m) => m.name) };
    cmd("set", "pause", "yes");
    paintRoom();
  }
}

function roomSkipHold(resume) {
  if (!room.hold) return;
  room.members.filter((m) => m.waiting && !m.host).forEach((m) => room.skip.add(m.id));
  room.hold = null;
  if (resume && pl.open && pl.s.paused) cmd("set", "pause", "no");
  paintRoom();
}

function roomRate(r) {
  const v = Math.round(r * 100) / 100;
  if (room.rateSet === v) return;
  room.rateSet = v;
  setProp("speed", v);
}

function roomReport() {
  const p = room.play;
  const s = pl.s;
  const wants = !!p && (!p.paused || !!p.hold);
  const mine = pl.open && sameMedia(pl.ctx, room.media);
  let ready = true;
  if (mine && !pl.waitHost) {
    const left = s.duration > 0 ? s.duration - (s.time || 0) : 99;
    const ahead = s.cache != null ? s.cache - (s.time || 0) : 99;
    ready = !!s.loaded && !s.buffering && (left < 5 || ahead >= (room.waiting ? 4 : 2));
  }
  const raw = wants && (!!room.joining || (mine && !ready));
  const t = Date.now();
  let next = room.waiting;
  if (raw) {
    if (room.waitSince == null) room.waitSince = t;
    if (t - room.waitSince >= 900) next = true;
  } else {
    room.waitSince = null;
    next = false;
  }
  if (next !== room.waiting && roomSend({ t: "status", waiting: next })) room.waiting = next;
}

function roomSync() {
  if (!roomGuest()) return;
  roomReport();
  const p = room.play;
  const s = pl.s;
  if (pl.waitHost) {
    const c = pl.ctx;
    if (pl.open && p && !p.paused && sameMedia(c, room.media) && pl.waitDur > 0 && roomPos(p) < pl.waitDur - 5) startPlayback(c.m, c.vid, c.label, c.stream, Math.floor(roomPos(p) * 1000), c.addon);
    return;
  }
  if (pl.open && sameMedia(pl.ctx, room.media)) guestTracks();
  if (!p || !pl.open || !sameMedia(pl.ctx, room.media) || !s.loaded || (p.vid && p.vid !== room.media.vid)) return;
  const t = Date.now();
  const want = roomPos(p);
  if (!!s.paused !== !!p.paused && t > room.cool.pause) {
    cmd("set", "pause", p.paused ? "yes" : "no");
    room.cool.pause = t + 800;
  }
  const drift = (s.time || 0) - want;
  if (!s.buffering && t > room.cool.seek && Math.abs(drift) > (p.paused ? 0.6 : 2.5)) {
    const target = Math.max(0, want + (p.paused ? 0 : 0.4));
    pl.seekTarget = target;
    pl.seekUntil = t + 2500;
    cmd("seek", target.toFixed(2), "absolute");
    room.cool.seek = t + 3000;
    roomRate(p.rate);
    return;
  }
  roomRate(p.paused || Math.abs(drift) < 0.5 ? p.rate : p.rate * (drift > 0 ? 0.95 : 1.05));
}

function roomEndWait() {
  pl.session++;
  pl.waitHost = true;
  pl.waitDur = pl.s.duration || 0;
  pl.s = { ...pl.s, loaded: false, buffering: false };
  pl.reveal = null;
  pl.menu = null;
  renderMenu();
  pl.ui.root.classList.add("loading");
  document.body.classList.remove("see-through", "ext-video");
  paintState();
  roomFollowMedia();
}

function roomTick() {
  if (!inRoom()) return;
  if (room.host) { hostWatch(); roomHoldCheck(); }
  else roomSync();
}

function roomMatch(groups, hint) {
  const all = groups.flatMap((g) => g.streams.filter((s) => s.url || s.infoHash).map((stream) => ({ stream, addon: g.addon })));
  const tests = [
    (s) => hint.infoHash && s.infoHash && String(s.infoHash).toLowerCase() === hint.infoHash && (hint.fileIdx == null || s.fileIdx == null || s.fileIdx === hint.fileIdx),
    (s) => hint.filename && s.behaviorHints?.filename === hint.filename,
    (s) => hint.bingeGroup && s.behaviorHints?.bingeGroup === hint.bingeGroup,
  ];
  for (const test of tests) {
    const hit = all.find((o) => test(o.stream));
    if (hit) return hit;
  }
  return (hint.addon && hint.name && all.find((o) => o.addon === hint.addon && o.stream.name === hint.name)) || null;
}

function roomFindStream(md) {
  const hint = md.hint || {};
  const bh = { filename: hint.filename, bingeGroup: hint.bingeGroup };
  if (hint.url) {
    const stream = { url: hint.url, name: hint.name, ...(roomGuest() ? { fromRoom: true } : {}), behaviorHints: { ...bh, notWebReady: hint.notWebReady || undefined, proxyHeaders: hint.headers ? { request: hint.headers } : undefined } };
    return Promise.resolve({ stream, addon: hint.addon || "" });
  }
  const torrent = hint.infoHash
    ? { stream: { infoHash: hint.infoHash, fileIdx: hint.fileIdx, sources: hint.sources, name: hint.name, behaviorHints: bh }, addon: hint.addon || "" }
    : null;
  if (torrent && TAURI) return Promise.resolve(torrent);
  return new Promise((resolve) => {
    let over = false;
    const end = (hit) => { if (!over) { over = true; clearTimeout(timer); resolve(hit || torrent); } };
    const timer = setTimeout(() => end(null), torrent ? 8000 : 15000);
    watchStreams(md.type, md.vid, (e) => { const hit = roomMatch(loadedGroups(e), hint); if (hit) end(hit); })
      .then((e) => end(roomMatch(loadedGroups(e), hint)), () => end(null));
  });
}

async function roomFollowMedia(asHost = false) {
  const md = room.media;
  if (!md || md.hint?.sealed || (room.host && !asHost)) return;
  if (pl.open && sameMedia(pl.ctx, md)) { roomSync(); return; }
  const token = `${md.id}|${md.vid}`;
  if (room.joining === token) return;
  room.joining = token;
  paintRoom();
  const hit = await roomFindStream(md);
  if (room.joining !== token) return;
  room.joining = null;
  const now = room.media;
  if (!inRoom() || !now || `${now.id}|${now.vid}` !== token) { paintRoom(); return; }
  const m = { id: md.id, type: md.type, name: md.name || "", poster: md.poster, background: md.background };
  if (!hit) {
    paintRoom();
    toast(tr("room.noSource", { name: roomHostName() }));
    openStreams(m, md.vid, md.label);
    return;
  }
  const at = room.play ? roomPos(room.play) : md.start;
  startPlayback(m, md.vid, md.label, hit.stream, Math.floor(at * 1000), hit.addon);
  paintRoom();
}

function roomFeed() {
  if (!room.feed) { room.feed = h("div", { id: "room-feed" }); document.body.append(room.feed); }
  return room.feed;
}

function roomChat(m) {
  room.chat.push(m);
  if (room.chat.length > 100) room.chat.shift();
  if (room.panel) { paintRoom(); return; }
  if (m.id === room.me) return;
  room.unread++;
  const el = h("div", { class: "room-bubble" }, h("b", {}, m.from), m.text);
  const feed = roomFeed();
  feed.append(el);
  while (feed.children.length > 3) feed.firstChild.remove();
  setTimeout(() => el.remove(), 7000);
  paintRoom();
}

function roomReact(m) {
  const el = h("div", { class: "room-float", style: `left:${62 + Math.random() * 30}%` }, h("span", {}, m.e), h("small", {}, m.from));
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

function roomName() {
  const saved = pref("roomName", "");
  if (saved) return saved;
  return app.user ? profileName(currentProfile()) : "";
}

function roomDialog({ join, code = "" }) {
  return new Promise((resolve) => {
    const done = (v) => { box.remove(); resolve(v); };
    const box = layer("edit room-dialog", () => done(null));
    const nameIn = h("input", { class: "pf-input focusable", maxlength: "20", placeholder: tr("room.namePh"), value: roomName(), autocomplete: "off", enterkeyhint: "go" });
    const codeIn = join ? h("input", { class: "pf-input focusable room-code-in", maxlength: "6", placeholder: tr("room.codePh"), value: code, autocapitalize: "characters", autocomplete: "off", spellcheck: "false", enterkeyhint: "next" }) : null;
    const msg = h("p", { class: "pin-msg" });
    const bad = (text, el) => { msg.textContent = text; msg.classList.add("bad"); el.focus(); };
    const pwIn = join ? null : h("input", { class: "pf-input focusable", maxlength: "32", placeholder: tr("room.pwPh"), autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "go", hidden: true });
    let usePw = false;
    const pick = (on) => h("button", { class: `pill focusable${on === usePw ? " on" : ""}`, "aria-pressed": String(on === usePw), onclick: () => setPw(on) }, on ? tr("room.pwOn") : tr("room.pwOff"));
    const pills = join ? null : h("div", { class: "room-pw-pick" });
    const setPw = (on) => {
      usePw = on;
      put(pills, pick(false), pick(true));
      pwIn.hidden = !on;
      if (on) pwIn.focus({ preventScroll: true });
      else $(".pill.on", pills)?.focus({ preventScroll: true });
    };
    if (pills) put(pills, pick(false), pick(true));
    const submit = () => {
      const name = nameIn.value.trim();
      const c = join ? codeIn.value.trim().toUpperCase() : "";
      if (join && !ROOM_CODE_RE.test(c)) { bad(tr("room.codeBad"), codeIn); return; }
      if (!name) { bad(tr("room.nameNeeded"), nameIn); return; }
      const pw = usePw ? pwIn.value : null;
      if (usePw && !roomPwOk(pw)) { bad(tr("room.pwBad"), pwIn); return; }
      setPref("roomName", name);
      done({ name, code: c, pw });
    };
    for (const el of [nameIn, codeIn, pwIn].filter(Boolean)) el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
    codeIn?.addEventListener("input", () => { codeIn.value = codeIn.value.toUpperCase(); });
    put(box, h("div", { class: "pf-card rd-split" },
      h("div", { class: "rd-info" },
        h("h2", {}, join ? tr("room.joinTitle") : tr("room.createTitle")),
        h("p", { class: "hint" }, join
          ? tr("room.joinHint")
          : tr("room.createHint")),
        join ? null : h("p", { class: "hint" }, tr("room.debridWarn"))),
      h("div", { class: "rd-form" },
        join ? [h("label", { class: "pf-label" }, tr("room.code")), codeIn] : null,
        h("label", { class: "pf-label" }, tr("room.yourName")), nameIn,
        join ? null : [h("label", { class: "pf-label" }, tr("room.pw")), pills, pwIn],
        msg,
        h("div", { class: "pf-row end" },
          h("button", { class: "btn focusable", onclick: () => done(null) }, tr("common.cancel")),
          h("button", { class: "btn primary focusable", onclick: submit }, join ? tr("room.join") : tr("room.create"))))));
    const first = TOUCH ? $(".btn.primary", box) : join && !code ? codeIn : !nameIn.value ? nameIn : $(".btn.primary", box);
    first.focus({ preventScroll: true });
  });
}

async function createRoom() {
  if (!canHostRoom()) { toast(app.user ? tr("room.needVideo") : tr("room.needLogin"), true); return; }
  const r = await roomDialog({ join: false });
  if (!r) return;
  let made;
  try { made = await call("room_create"); } catch (e) { toast(e, true); return; }
  if (!made?.code || !made?.hostKey) { toast(tr("room.badReply"), true); return; }
  if (inRoom()) roomStop(room.host);
  room.hostPos = curTime();
  roomStart({ code: made.code, key: made.hostKey, name: r.name });
  if (r.pw) room.secretWanted = r.pw;
  roomPanel();
}

async function joinRoom(code) {
  const r = await roomDialog({ join: true, code: code || "" });
  if (!r) return;
  if (inRoom() && room.code === r.code) { roomPanel(); return; }
  if (inRoom()) roomStop(room.host);
  roomStart({ code: r.code, key: null, name: r.name });
  toast(tr("room.joining", { code: r.code }));
}

function roomMenu() {
  if (inRoom()) { roomPanel(); return; }
  const done = () => box.remove();
  const box = layer("edit", done);
  const host = canHostRoom();
  put(box, h("div", { class: "pf-card" },
    h("h2", {}, tr("tg.title")),
    h("p", { class: "hint" }, tr("room.menuHint")),
    app.user ? null : h("p", { class: "hint" }, tr("room.menuLogin")),
    h("div", { class: "pf-row stack" },
      host ? h("button", { class: "btn primary focusable", onclick: () => { done(); createRoom(); } }, tr("room.createForThis")) : null,
      h("button", { class: "btn focusable", onclick: () => { done(); joinRoom(""); } }, tr("tg.joinByCode")),
      h("button", { class: "btn ghost focusable", onclick: done }, tr("common.cancel")))));
  ($(".btn.primary", box) || $(".btn", box))?.focus({ preventScroll: true });
}

function roomLeavePrompt() {
  return new Promise((resolve) => {
    const done = (v) => { box.remove(); resolve(v); };
    const box = layer("edit", () => done(false));
    put(box, h("div", { class: "pf-card" },
      h("h2", {}, tr("room.leaveAsk")),
      h("p", { class: "hint" }, tr("room.leaveHint", { name: roomHostName(), code: room.code })),
      h("div", { class: "pf-row end" },
        h("button", { class: "btn danger focusable", onclick: () => done(true) }, tr("room.leave")),
        h("button", { class: "btn primary focusable", onclick: () => done(false) }, tr("room.stay")))));
    $(".btn.primary", box).focus({ preventScroll: true });
  });
}

async function roomCopy() {
  const link = roomInvite();
  try { await navigator.clipboard.writeText(link); toast(tr("room.copied")); }
  catch (e) { toast(tr("room.inviteLink", { link })); }
}

function roomStatusText() {
  if (!room.online) return room.tries ? tr("room.retrying") : tr("room.connectingShort");
  if (room.host) return room.hold ? tr("room.waitingFor", { names: room.hold.names.join(", ") }) : tr("room.youHost");
  if (!room.hostOnline) return tr("room.hostLost");
  if (!room.media) return tr("room.waitPick", { name: roomHostName() });
  if (room.joining) return tr("room.finding");
  const what = [room.media.name, room.media.label].filter(Boolean).join(" · ");
  return tr("room.controlling", { name: roomHostName() }) + (what ? ` · ${what}` : "");
}

function paintPart(el, sig, build) {
  if (el._sig === sig) return;
  el._sig = sig;
  put(el, build());
}

function paintRoomPanel() {
  const box = room.panel;
  if (!box || !inRoom()) return;
  const p = box._parts;
  paintPart(p.head, room.code, () => [
    h("div", {}, h("small", {}, tr("room.code")), h("b", { class: "room-code" }, room.code)),
    h("div", { class: "room-share" },
      h("button", { class: "btn focusable room-copy", onclick: roomCopy }, tr("room.copy")),
      navigator.share ? h("button", { class: "btn focusable", onclick: () => navigator.share({ title: tr("room.shareTitle"), text: tr("room.shareText", { code: room.code }), url: roomInvite() }).catch(() => {}) }, tr("common.share")) : null),
  ]);
  const status = roomStatusText();
  paintPart(p.status, `${status}|${!!room.hold}`, () => [h("span", {}, status), room.hold ? h("button", { class: "btn focusable", onclick: () => roomSkipHold(true) }, tr("room.skipWait")) : null]);
  const pwSig = `${room.host}|${room.locked}|${room.host ? room.pw || "" : ""}`;
  paintPart(p.secret, pwSig, () => room.host
    ? [
      h("span", { class: "room-lock-text" }, h("i", { html: room.locked ? ICON.lock : ICON.unlock }), room.locked ? (room.pw ? tr("room.pwIsOn", { pw: room.pw }) : tr("room.pwGuest")) : tr("room.pwIsOff")),
      h("div", { class: "room-share" },
        h("button", { class: "btn focusable", onclick: roomSetSecret }, room.locked ? tr("room.pwChange") : tr("room.pwSet")),
        room.locked ? h("button", { class: "btn focusable", onclick: roomDropSecret }, tr("room.pwRemove")) : null),
    ]
    : room.locked ? h("span", { class: "room-lock-text" }, h("i", { html: ICON.lock }), tr("room.pwGuest")) : null);
  const canHand = room.host && room.canHand;
  paintPart(p.people, `${canHand}|${JSON.stringify(room.members)}`, () => room.members.map((m) => {
    const bits = [
      h("i", { class: "pf-face", style: `background:${roomColor(m.id)}` }, firstLetter(m.name)), m.name,
      m.host ? h("em", {}, tr("room.hostTag")) : null, m.id === room.me ? h("em", {}, tr("room.you")) : null, m.waiting ? h("em", { class: "busy" }, tr("src.loading")) : null,
    ];
    if (!canHand || m.host || m.id === room.me) return h("span", { class: `room-person ${m.waiting ? "wait" : ""}` }, ...bits);
    return h("button", { class: `room-person hand focusable ${m.waiting ? "wait" : ""}`, title: tr("room.handAsk", { name: m.name }), onclick: () => roomHandover(m) }, ...bits, h("em", { class: "act" }, tr("room.hand")));
  }));
  paintPart(p.reacts, room.reactions.join(" "), () => room.reactions.map((e) => h("button", { class: "room-react-btn focusable", "aria-label": tr("room.react", { e }), onclick: () => roomSend({ t: "react", e }) }, e)));
  const last = room.chat[room.chat.length - 1];
  paintPart(p.log, `${room.chat.length}|${last?.at || 0}`, () => room.chat.length
    ? room.chat.map((m) => h("p", { class: m.id === room.me ? "me" : "" }, h("b", {}, m.from), m.text))
    : h("p", { class: "hint" }, tr("room.noChat")));
  p.log.scrollTop = p.log.scrollHeight;
  const rejoin = !room.host && !!room.media && !pl.open && !room.joining;
  paintPart(p.foot, `${room.host}|${rejoin}`, () => [
    h("button", { class: "btn danger focusable", onclick: () => { const host = room.host; roomStop(host); toast(host ? tr("room.closedByYou") : tr("room.left")); } }, room.host ? tr("room.close") : tr("room.leave")),
    rejoin ? h("button", { class: "btn primary focusable", onclick: () => { box._close(); roomFollowMedia(); } }, tr("room.watchWith")) : null,
  ]);
}

function roomPanel() {
  if (!inRoom()) return;
  if (room.panel) return;
  const close = () => { box.remove(); if (room.panel === box) room.panel = null; paintRoom(); if (pl.open) wake(); };
  const box = layer("room-layer", close);
  box._close = close;
  room.panel = box;
  room.unread = 0;
  const input = h("input", { class: "pf-input room-input focusable", maxlength: "300", placeholder: tr("room.chatPh"), enterkeyhint: "send", autocomplete: "off" });
  const send = () => {
    const text = input.value.trim();
    if (!text) return;
    if (roomSend({ t: "chat", text })) { input.value = ""; showEmoji(false); }
    else toast(tr("room.reconnecting"), true);
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  box.addEventListener("click", (e) => {
    if (e.target === box) { close(); return; }
    if (!picker.hidden && !e.target.closest(".room-emoji, .room-emoji-toggle")) showEmoji(false);
  });
  const put1 = (emoji) => {
    const at = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? at;
    const next = input.value.slice(0, at) + emoji + input.value.slice(end);
    if (next.length > 300) return;
    input.value = next;
    const caret = at + emoji.length;
    try { input.setSelectionRange(caret, caret); } catch (e) {}
  };
  const picker = h("div", { class: "room-emoji", hidden: true, role: "listbox", "aria-label": tr("room.emoji") },
    CHAT_EMOJI.map((e) => h("button", { class: "room-emoji-btn focusable", "aria-label": e, onclick: () => put1(e) }, e)));
  const showEmoji = (on) => {
    picker.hidden = !on;
    emojiBtn.setAttribute("aria-expanded", String(on));
  };
  const emojiBtn = h("button", { class: "btn focusable room-emoji-toggle", "aria-label": tr("room.emoji"), "aria-expanded": "false", onclick: () => {
    showEmoji(picker.hidden);
    if (!picker.hidden) $(".room-emoji-btn", picker)?.focus({ preventScroll: true });
  } }, "😊");
  const parts = { head: h("div", { class: "room-head" }), status: h("div", { class: "room-status" }), secret: h("div", { class: "room-secret" }), people: h("div", { class: "room-people" }), reacts: h("div", { class: "room-reacts" }), log: h("div", { class: "room-log" }), foot: h("div", { class: "pf-row room-foot" }) };
  box._parts = parts;
  put(box, h("div", { class: "room-card" },
    h("button", { class: "pl-menu-x focusable", "aria-label": tr("common.close"), html: ICON.close, onclick: close }),
    h("div", { class: "room-col" }, h("h2", {}, tr("tg.title")), parts.head, parts.status, parts.secret, parts.people),
    h("div", { class: "room-col talk" },
      parts.reacts,
      parts.log,
      h("div", { class: "room-send" }, picker, emojiBtn, input, h("button", { class: "btn primary focusable", onclick: send }, tr("common.send"))),
      parts.foot)));
  paintRoom();
  (TOUCH ? $(".room-copy", box) : input)?.focus({ preventScroll: true });
}

function paintRoom() {
  if (!room.pill) {
    room.pill = h("button", { id: "room-pill", class: "focusable", hidden: true, onclick: () => roomPanel() });
    document.body.append(room.pill);
  }
  const pill = room.pill;
  pill.hidden = !inRoom() || !!room.panel;
  if (inRoom()) {
    const n = room.members.length || 1;
    const text = !room.online ? tr("tg.connecting")
      : room.host ? tr("room.badgeHost", { code: room.code, n })
      : !room.media ? tr("room.badgeWait", { code: room.code })
      : room.joining ? tr("room.opening")
      : tr("room.badgeJoin", { code: room.code });
    put(pill, h("span", { class: "room-dot", html: ICON.people }), h("span", {}, text), room.unread ? h("b", {}, String(room.unread)) : null);
  }
  paintRoomPanel();
  paintNav();
  document.body.classList.toggle("in-room", inRoom());
  if (pl.ui) {
    pl.ui.more.classList.toggle("unread", inRoom() && room.unread > 0);
    if (pl.menu === "more") renderMenu();
    pl.ui.roomCount.hidden = !inRoom();
    pl.ui.roomCount.textContent = inRoom() ? String(room.unread || room.members.length || 1) : "";
    pl.ui.roomCount.classList.toggle("unread", room.unread > 0);
    if (pl.ui.lockRoomCount) {
      pl.ui.lockRoomCount.hidden = !room.unread;
      pl.ui.lockRoomCount.textContent = room.unread ? String(room.unread) : "";
    }
    pl.ui.root.classList.toggle("room-guest", roomGuest());
    if (pl.open) paintState();
  }
}

const CAST_WS = ROOM_WS.replace(/room\/$/, "cast/");
const CAST_SCREEN = LG_TV || (!!TAURI && !TOUCH);
const CAST_REMOTE = TOUCH;
const CAST_BEAT_MS = 5000;
const CAST_PING_MS = 30000;
const cast = { ws: null, role: null, tries: 0, ticketFails: 0, timer: 0, beat: 0, ping: 0, screens: [], target: null, targetName: "", state: null, at: 0, from: null, sig: "", last: null, sentAt: 0, panel: null, chip: null, pick: null, opts: null, optsWant: false, optsSig: "", optsRev: 0, optsRef: null, view: null };
const CAST_PICK_CMDS = new Set(["sub", "addsub", "audio", "source", "ep"]);
const CAST_ROOM_CMDS = new Set([...CAST_PICK_CMDS, "next", "delay", "speed"]);

function castStore(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
  return null;
}

function castId() {
  let id = castStore("wistv.castId");
  if (typeof id !== "string" || !/^[a-z0-9]{16}$/.test(id)) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
    castStore("wistv.castId", id);
  }
  return id;
}

function castName() {
  if (CAST_SCREEN) return TV_APP ? tr("cast.tv") : tr("cast.pc");
  return roomName() || tr("cast.phone");
}

async function castTicket() {
  const uid = app.user?._id;
  const saved = castStore("wistv.castTicket");
  if (saved && saved.uid === uid && saved.hub && saved.token) return saved;
  const r = await call("cast_token");
  if (!r?.hub || !r?.token) throw new Error(tr("room.badReply"));
  const t = { uid, hub: r.hub, token: r.token };
  castStore("wistv.castTicket", t);
  return t;
}

function castStart() {
  if (!app.user || app.guest) { castStop(); return; }
  const role = CAST_SCREEN ? "screen" : CAST_REMOTE && !document.hidden ? "remote" : null;
  if (!role) { castStop(); return; }
  if (cast.role === role && (cast.ws || cast.timer)) return;
  cast.ticketFails = 0;
  castConnect(role);
}

function castStop() {
  const ws = cast.ws;
  cast.role = null;
  cast.ws = null;
  clearTimeout(cast.timer);
  cast.timer = 0;
  clearInterval(cast.beat);
  clearInterval(cast.ping);
  if (ws) try { ws.close(1000, "bye"); } catch (e) {}
  cast.screens = [];
  paintCast();
}

async function castConnect(role) {
  castStop();
  cast.role = role;
  let t;
  try { t = await castTicket(); cast.ticketFails = 0; } catch (e) {
    if (++cast.ticketFails >= 3) { cast.role = null; return; }
    castRetry();
    return;
  }
  if (cast.role !== role || cast.ws) return;
  const q = new URLSearchParams({ t: t.token, role, id: castId(), name: castName() });
  let ws;
  try { ws = new WebSocket(`${CAST_WS}${t.hub}/ws?${q}`); } catch (e) { castRetry(); return; }
  cast.ws = ws;
  ws.onopen = () => {
    if (cast.ws !== ws) return;
    cast.tries = 0;
    clearInterval(cast.ping);
    cast.ping = setInterval(() => castSend({ t: "ping", c: Date.now() }), CAST_PING_MS);
    if (role === "screen") {
      cast.sig = "";
      castReport(true);
      clearInterval(cast.beat);
      cast.beat = setInterval(() => castReport(false), 1000);
    }
  };
  ws.onmessage = (e) => {
    if (cast.ws !== ws) return;
    let m;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m && typeof m === "object") castMessage(m);
  };
  ws.onclose = (e) => {
    if (cast.ws !== ws) return;
    cast.ws = null;
    clearInterval(cast.beat);
    clearInterval(cast.ping);
    cast.screens = [];
    paintCast();
    if (e.code === 4401) castStore("wistv.castTicket", null);
    if (e.code === 4001 || !cast.role) return;
    castRetry();
  };
}

function castRetry() {
  const role = cast.role;
  if (!role) return;
  cast.tries++;
  clearTimeout(cast.timer);
  cast.timer = setTimeout(() => { cast.timer = 0; if (cast.role === role && !cast.ws) castConnect(role); }, Math.min(60000, 2000 * 2 ** Math.min(cast.tries - 1, 5)));
}

function castSend(msg) {
  if (cast.ws?.readyState !== 1) return false;
  try { cast.ws.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
}

function castMessage(m) {
  if (m.t === "screens") {
    cast.screens = Array.isArray(m.list) ? m.list : [];
    const on = cast.screens.find((s) => s.id === cast.target);
    if (on) { cast.state = on.state; cast.at = Date.now(); }
    paintCast();
  } else if (m.t === "state") {
    const s = cast.screens.find((x) => x.id === m.id);
    if (s) s.state = m.state;
    if (m.id === cast.target) { cast.state = m.state; cast.at = Date.now(); paintCast(); }
  } else if (m.t === "opts") {
    if (m.id === cast.target) { cast.opts = m.opts && typeof m.opts === "object" ? m.opts : null; paintCastPanel(); paintCastView(); }
  } else if (m.t === "gone") {
    if (m.id === cast.target) { toast(tr("cast.gone"), true); castEnd(); }
  } else if (m.t === "cast" && cast.role === "screen") {
    castPlay(m);
  } else if (m.t === "cmd" && cast.role === "screen") {
    castCmd(m);
  }
}

function castParty(r) {
  if (!r || typeof r !== "object" || !ROOM_CODE_RE.test(String(r.code || ""))) return null;
  const key = typeof r.key === "string" && r.key ? r.key : null;
  const name = String(r.name || "").trim().slice(0, 32) || roomName() || tr("cast.tv");
  return { code: r.code, key, name, pw: typeof r.pw === "string" ? r.pw : null };
}

async function castPlay(m) {
  const md = m.media;
  if (!md?.id || !md?.vid) return;
  const party = castParty(md.room);
  if (inRoom() && (!party || party.code !== room.code || (party.key && !room.host))) roomStop(room.host);
  if (!$("#sheet").hidden) closeSheet();
  toast(tr("cast.incoming", { name: m.by || tr("cast.phone") }));
  cast.from = m.from || null;
  if (party) {
    if (!inRoom()) roomStart(party);
    if (!room.host) { roomFollowMedia(); return; }
  }
  const [hit, full] = await Promise.all([roomFindStream(md), md.type === "series" ? call("meta", { kind: md.type, id: md.id }).catch(() => null) : null]);
  const meta = { id: md.id, type: md.type, name: md.name || "", poster: md.poster, background: md.background };
  if (Array.isArray(full?.videos)) meta.videos = full.videos;
  if (!hit) { toast(tr("cast.noSource"), true); openStreams(meta, md.vid, md.label); return; }
  castSubTake(md);
  startPlayback(meta, md.vid, md.label, hit.stream, Math.floor((md.start || 0) * 1000), hit.addon);
}

function castClip(v, n = 90) {
  const t = [...String(v || "").replace(/\s+/g, " ").trim()];
  return t.length > n ? t.slice(0, n - 1).join("") + "…" : t.join("");
}

function castOptsOf() {
  const c = pl.ctx;
  if (!pl.open || !c) return null;
  const ref = { audio: pl.tracks.filter((t) => t.type === "audio"), subs: pl.tracks.filter((t) => t.type === "sub"), extra: addonSubList(), srcs: [], eps: [] };
  const sid = pl.s.sid;
  const o = {
    guest: roomGuest(),
    audio: ref.audio.map((t) => ({ l: castClip(trackLabel(t)), on: !!t.selected })),
    subs: ref.subs.map((t) => ({ l: castClip(trackLabel(t)), on: !!t.selected })),
    off: !sid || sid === "no" || sid === "false",
    extra: Array.isArray(pl.subs) ? ref.extra.map((x) => ({ l: castClip(langName(x.lang) || tr("common.unknown"), 40), n: castClip([subCredit(x.url) || subLabel(x), x.addon].filter(Boolean).join(" · ")), on: ref.subs.some((t) => t.selected && t.file === x.url) })) : null,
    srcs: null,
    eps: null,
    speed: pl.s.speed || 1,
    delay: Math.round((pl.s.subDelay || 0) * 10) / 10,
    next: !!pl.ui && !pl.ui.next.hidden,
  };
  if (!isTvCtx(c) && pl.sources?.vid === c.vid) {
    o.srcs = [];
    for (const g of pl.sources.groups || []) {
      for (const st of g.streams) {
        if (ref.srcs.length >= 60) break;
        if (st.externalUrl && !st.url && !st.infoHash) continue;
        const q = quality(st);
        ref.srcs.push({ stream: st, addon: g.addon });
        o.srcs.push({ g: castClip(g.addon, 40), l: castClip([...q.tags.map(([t]) => t), (st.name || g.addon)].join(" ")), n: castClip([q.size, q.seeds ? `${q.seeds} seed` : "", st.infoHash ? "Torrent" : ""].filter(Boolean).join(" · ") || (st.title || st.description || "").split(/\r?\n/)[0]), on: sameStream(st, c.stream) });
      }
    }
    o.srcWait = !!pl.sources.pending;
  }
  if (c.m.type === "series" && Array.isArray(c.m.videos)) {
    const now = new Date();
    ref.eps = c.m.videos.filter((v) => v.id).sort(epSort).slice(0, 300);
    o.eps = ref.eps.map((v) => ({ s: v.season ?? 0, e: v.episode ?? v.number ?? null, l: castClip(v.title || v.name || "", 60), on: v.id === c.vid, off: !!(v.released && new Date(v.released) > now) }));
  }
  return { o, ref };
}

function castOptsPush(force) {
  if (cast.role !== "screen" || cast.ws?.readyState !== 1) return;
  if (!pl.open) {
    if (cast.optsSig !== "none") { cast.optsSig = "none"; cast.optsRef = null; castSend({ t: "opts", opts: null }); }
    return;
  }
  if (!cast.optsWant && !force) return;
  const got = castOptsOf();
  if (!got) return;
  let body = JSON.stringify(got.o);
  while (body.length > 28000 && got.o.eps?.length > 1) { const keep = Math.ceil(got.o.eps.length / 2); const at = Math.max(0, Math.min(got.o.eps.findIndex((e) => e.on) - (keep >> 1), got.o.eps.length - keep)); got.o.eps = got.o.eps.slice(at, at + keep); got.ref.eps = got.ref.eps.slice(at, at + keep); body = JSON.stringify(got.o); }
  if (body === cast.optsSig && !force) return;
  if (body !== cast.optsSig) cast.optsRev++;
  cast.optsSig = body;
  cast.optsRef = got.ref;
  castSend({ t: "opts", opts: { ...got.o, rev: cast.optsRev } });
}

function castCmd(m) {
  if (!pl.open) return;
  if (m.cmd === "opts") { cast.optsWant = true; loadAddonSubs(); loadSources(); castOptsPush(true); return; }
  if ((CAST_PICK_CMDS.has(m.cmd) && (m.rev !== cast.optsRev || !cast.optsRef)) || (CAST_ROOM_CMDS.has(m.cmd) && roomGuest())) { castOptsPush(true); return; }
  const ref = cast.optsRef;
  const at = (list) => (Number.isInteger(m.value) ? list?.[m.value] : null) || null;
  if (m.cmd === "pause" && !pl.s.paused) togglePause();
  else if (m.cmd === "play" && pl.s.paused) togglePause();
  else if (m.cmd === "seek" && Number.isFinite(m.value)) { seekTo(m.value); wake(); }
  else if (m.cmd === "volume" && Number.isFinite(m.value)) setVolume(m.value);
  else if (m.cmd === "stop") { if (roomGuest()) roomStop(false); closePlayer(); }
  else if (m.cmd === "sub") { if (m.value === -1) chooseSub(null); else if (at(ref.subs)) chooseSub(at(ref.subs)); }
  else if (m.cmd === "addsub" && at(ref.extra)) chooseAddonSub(at(ref.extra));
  else if (m.cmd === "audio" && at(ref.audio)) setProp("aid", at(ref.audio).id);
  else if (m.cmd === "speed" && SPEEDS.includes(m.value)) setSpeed(m.value);
  else if (m.cmd === "delay" && Number.isFinite(m.value) && Math.abs(m.value) <= 1) nudgeDelay(m.value);
  else if (m.cmd === "source" && at(ref.srcs)) switchSource(at(ref.srcs).stream, at(ref.srcs).addon);
  else if (m.cmd === "ep" && at(ref.eps) && at(ref.eps).id !== pl.ctx?.vid) playEpisode(at(ref.eps), false);
  else if (m.cmd === "next" && !pl.ui.next.hidden) playNext(false);
  setTimeout(() => { castReport(true); castOptsPush(false); }, 400);
}

function castReport(force) {
  if (cast.role !== "screen" || cast.ws?.readyState !== 1) return;
  if (!pl.open) cast.optsWant = false;
  castOptsPush(false);
  const c = pl.open ? pl.ctx : null;
  const st = c ? { title: [c.m?.name, c.label && c.label !== c.m?.name ? c.label : ""].filter(Boolean).join(" · "), poster: c.m?.poster || null, time: Math.round(curTime() * 10) / 10, duration: pl.s.duration || 0, paused: !!pl.s.paused, volume: pl.s.volume ?? null, from: cast.from } : null;
  const sig = st ? `${st.title}|${st.paused}|${Math.round(st.duration)}` : "none";
  const now = Date.now();
  const was = cast.last;
  const drift = st && was ? Math.abs(st.time - (was.time + (was.paused ? 0 : (now - cast.sentAt) / 1000))) : 0;
  if (!force && sig === cast.sig && (!st || (drift < 3 && now - cast.sentAt < CAST_BEAT_MS))) return;
  cast.sig = sig;
  cast.last = st;
  cast.sentAt = now;
  if (!st) cast.from = null;
  castSend({ t: "state", state: st });
}

function castOk() {
  return CAST_REMOTE && pl.open && !!pl.ctx && !String(pl.ctx.vid).startsWith("local:") && !roomGuest();
}

function castable() {
  return castOk() && cast.screens.length > 0;
}

function castPickList() {
  if (!cast.pick?.isConnected) { cast.pick = null; return; }
  const sig = JSON.stringify(cast.screens.map((s) => [s.id, s.name, s.state?.title]));
  if (cast.pick._sig === sig) return;
  cast.pick._sig = sig;
  const list = cast.pick.querySelector(".cast-list");
  const had = list.contains(document.activeElement);
  put(list, ...(cast.screens.length ? cast.screens.map((s) => h("button", { class: "cast-screen focusable", onclick: () => { cast.pick?.remove(); castTo(s); } },
    h("span", { class: "cast-ico", html: ICON.tv }),
    h("span", { class: "cast-name" }, s.name || tr("cast.tv"), s.state?.title ? h("small", {}, tr("cast.playing", { title: s.state.title })) : null)))
    : [h("p", { class: "cast-none" }, tr("cast.none"))]));
  if (had || !cast.pick.contains(document.activeElement)) ($(".cast-screen", list) || $(".btn", cast.pick))?.focus({ preventScroll: true });
}

function castPick() {
  if (!castOk()) return;
  const box = layer("edit cast-layer", () => box.remove());
  cast.pick = box;
  put(box, h("div", { class: "room-card cast-card" },
    h("h2", {}, tr("cast.title")),
    h("p", { class: "hint" }, tr("cast.hint")),
    h("div", { class: "cast-list" }),
    h("div", { class: "pf-row end" }, h("button", { class: "btn focusable", onclick: () => box.remove() }, tr("common.cancel")))));
  castPickList();
}

function castSubOf() {
  const url = currentSubUrl();
  const pick = subPicks()[pl.ctx.m.id];
  if (!url) return pick?.off ? { off: true } : null;
  const lang = pl.tracks.find((t) => t.type === "sub" && t.file === url)?.lang || pick?.lang;
  return { url, lang, timing: savedTiming(url) };
}

function castSubTake(md) {
  const s = md.sub;
  if (!s || typeof s !== "object") return;
  if (s.off) { keepSub(md.id, { off: true }); return; }
  if (typeof s.url !== "string" || !/^https?:\/\//.test(s.url)) return;
  keepSub(md.id, { lang: typeof s.lang === "string" ? s.lang : undefined, url: s.url });
  const t = s.timing;
  if (!t || !Number.isFinite(t.d)) return;
  const segs = Array.isArray(t.s) && t.s.every((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])) ? t.s : null;
  keepTiming(`${md.vid}|${s.url}`, t.d, Number.isFinite(t.r) && t.r > 0 ? t.r : 1, segs);
}

function castTo(s) {
  if (!castable()) return;
  const media = roomMediaOf(pl.ctx, curTime());
  media.sub = castSubOf();
  if (inRoom()) media.room = { code: room.code, key: room.host ? room.key : null, pw: room.pw, name: room.name };
  if (!castSend({ t: "cast", to: s.id, media })) { toast(tr("cast.offline"), true); return; }
  cast.target = s.id;
  cast.targetName = s.name || tr("cast.tv");
  cast.state = null;
  cast.opts = null;
  if (inRoom()) { roomStop(false); toast(tr("room.toTv", { name: cast.targetName })); }
  closePlayer();
  castPanel();
}

function castEnd() {
  cast.target = null;
  cast.state = null;
  cast.opts = null;
  cast.view?.box.remove();
  cast.view = null;
  cast.panel?.remove();
  cast.panel = null;
  paintCast();
}

function castTime() {
  const s = cast.state;
  if (!s) return 0;
  const t = s.time + (s.paused ? 0 : (Date.now() - cast.at) / 1000);
  return s.duration ? Math.min(s.duration, t) : t;
}

function castCommand(cmd, value, rev) {
  if (!cast.target) return;
  if (!castSend({ t: "cmd", to: cast.target, cmd, value, rev })) { toast(tr("cast.offline"), true); return; }
  if (cast.state && (cmd === "pause" || cmd === "play")) { cast.state = { ...cast.state, time: castTime(), paused: cmd === "pause" }; cast.at = Date.now(); }
  if (cast.state && cmd === "seek") { cast.state = { ...cast.state, time: value }; cast.at = Date.now(); }
  paintCast();
}

function castPanel() {
  if (!cast.target) return;
  cast.panel?.remove();
  const close = () => { clearInterval(timer); box.remove(); if (cast.panel === box) cast.panel = null; paintCast(); };
  const box = layer("edit cast-layer", close);
  cast.panel = box;
  const ui = {
    poster: h("img", { class: "cast-poster", alt: "" }),
    title: h("h3", { class: "cast-title" }),
    status: h("p", { class: "hint" }),
    seek: h("input", { type: "range", class: "cast-seek focusable", min: "0", max: "1", step: "1", value: "0" }),
    time: h("span", { class: "cast-time" }),
    play: h("button", { class: "icon-btn cast-play focusable", onclick: () => castCommand(cast.state?.paused ? "play" : "pause") }),
    more: h("div", { class: "cast-more" }),
  };
  ui.seek.addEventListener("change", () => castCommand("seek", Number(ui.seek.value)));
  ui.seek.addEventListener("input", () => { box._dragging = true; ui.time.textContent = `${secs(Number(ui.seek.value))} / ${secs(cast.state?.duration)}`; });
  ui.seek.addEventListener("change", () => { box._dragging = false; });
  box._ui = ui;
  put(box, h("div", { class: "room-card cast-card" },
    h("h2", {}, tr("cast.on", { name: cast.targetName })),
    ui.poster, ui.title, ui.status,
    h("div", { class: "cast-bar" }, ui.seek, ui.time),
    h("div", { class: "cast-ctl" },
      h("button", { class: "icon-btn focusable", "aria-label": tr("pl.back10"), html: ICON.back10, onclick: () => castCommand("seek", Math.max(0, castTime() - 10)) }),
      ui.play,
      h("button", { class: "icon-btn focusable", "aria-label": tr("pl.fwd10"), html: ICON.fwd10, onclick: () => castCommand("seek", castTime() + 10) })),
    ui.more,
    h("div", { class: "pf-row end" },
      h("button", { class: "btn focusable", onclick: () => { castCommand("stop"); castEnd(); } }, tr("cast.stop")),
      h("button", { class: "btn primary focusable", onclick: close }, tr("cast.hide")))));
  const timer = setInterval(() => { if (!box.isConnected) { clearInterval(timer); return; } paintCastPanel(); }, 1000);
  castCommand("opts");
  paintCast();
}

function castMoreBtn(icon, label, onclick) {
  return h("button", { class: "cast-more-btn focusable", onclick }, h("span", { html: ICON[icon] }), h("span", {}, label));
}

function paintCastMore(ui) {
  const o = cast.state ? cast.opts : null;
  const speed = o?.speed || 1;
  const sig = o ? [!!o.srcs, !!o.eps?.length, !!o.next, speed].join("|") : "";
  if (ui.more._sig === sig) return;
  ui.more._sig = sig;
  const had = ui.more.contains(document.activeElement) ? [...ui.more.children].indexOf(document.activeElement) : -1;
  put(ui.more, ...(!o ? [] : [
    castMoreBtn("cc", tr("set.subs"), () => castView("tracks")),
    o.srcs ? castMoreBtn("source", tr("pl.src"), () => castView("sources")) : null,
    o.eps?.length ? castMoreBtn("list", tr("ep.list"), () => castView("eps")) : null,
    castMoreBtn("speed", speed === 1 ? tr("pl.speed") : `${speed}×`, () => castView("speed")),
    o.next ? castMoreBtn("next", tr("pl.next"), () => castCommand("next")) : null,
  ]));
  ui.more.hidden = !o;
  if (had >= 0) (ui.more.children[had] || ui.more.lastElementChild)?.focus({ preventScroll: true });
}

function castView(kind) {
  if (!cast.target) return;
  cast.view?.box.remove();
  const close = () => { box.remove(); if (cast.view?.box === box) cast.view = null; cast.panel?.classList.remove("under"); };
  cast.panel?.classList.add("under");
  const box = layer("edit cast-layer cast-view", close);
  const titles = { tracks: tr("pl.subsAudio"), sources: tr("src.title"), eps: tr("ep.list"), speed: tr("pl.speedTitle") };
  const list = h("div", { class: "cast-opts" });
  put(box, h("div", { class: "room-card cast-card" },
    h("h2", {}, titles[kind]),
    list,
    h("div", { class: "pf-row end" }, h("button", { class: "btn primary focusable", onclick: close }, tr("common.close")))));
  cast.view = { box, kind, list };
  paintCastView();
}

function castOpt(label, note, on, onclick, off) {
  return h("button", { class: `cast-opt focusable ${on ? "on" : ""}`, disabled: off || null, "aria-pressed": on ? "true" : "false", onclick },
    h("span", { class: "cast-opt-l" }, label), note ? h("small", {}, note) : null);
}

function paintCastView() {
  const v = cast.view;
  if (!v?.box.isConnected) { cast.view = null; return; }
  const o = cast.opts;
  const sig = JSON.stringify([v.kind, o]);
  if (v.sig === sig) return;
  v.sig = sig;
  const keep = v.list.scrollTop;
  const focus = v.list.contains(document.activeElement) ? [...v.list.querySelectorAll("button")].indexOf(document.activeElement) : -1;
  const rev = o?.rev;
  const locked = !!o?.guest;
  const head = (text) => h("h3", { class: "cast-opts-h" }, text);
  const wait = () => h("div", { class: "spinner small" });
  const none = (text) => h("p", { class: "cast-none" }, text);
  const out = [];
  if (!o) out.push(wait());
  else if (locked) out.push(h("p", { class: "hint" }, tr("cast.locked")));
  if (o && v.kind === "tracks") {
    out.push(head(tr("set.subs")),
      castOpt(tr("set.subsOff"), "", o.off, () => castCommand("sub", -1, rev), locked),
      ...(o.subs || []).map((t, i) => castOpt(t.l, "", t.on, () => castCommand("sub", i, rev), locked)),
      h("div", { class: "cast-delay" }, h("span", {}, tr("sub.delay")),
        h("button", { class: "btn focusable", disabled: locked || null, onclick: () => castCommand("delay", -0.1) }, "−0.1s"),
        h("b", {}, `${(o.delay || 0).toFixed(1)}s`),
        h("button", { class: "btn focusable", disabled: locked || null, onclick: () => castCommand("delay", 0.1) }, "+0.1s")),
      head(tr("sub.fromAddons")),
      ...(o.extra === null ? [wait()] : o.extra?.length ? o.extra.map((x, i) => castOpt(x.l, x.n, x.on, () => castCommand("addsub", i, rev), locked)) : [none(tr("sub.none"))]),
      head(tr("trk.audio")),
      ...(o.audio?.length ? o.audio.map((t, i) => castOpt(t.l, "", t.on, () => castCommand("audio", i, rev), locked)) : [none(tr("common.noInfo"))]));
  } else if (o && v.kind === "sources") {
    let group = null;
    (o.srcs || []).forEach((x, i) => {
      if (x.g !== group) { group = x.g; out.push(head(x.g)); }
      out.push(castOpt(x.l, x.on ? [tr("src.playing"), x.n].filter(Boolean).join(" · ") : x.n, x.on, () => { if (!x.on) castCommand("source", i, rev); }, locked));
    });
    if (o.srcWait) out.push(wait());
    else if (!o.srcs?.length) out.push(none(tr("src.noneShort")));
  } else if (o && v.kind === "eps") {
    let season = null;
    (o.eps || []).forEach((x, i) => {
      if (x.s !== season) { season = x.s; out.push(head(x.s === 0 ? tr("ep.special") : tr("ep.season", { n: x.s }))); }
      out.push(castOpt(`${x.e ?? "?"}. ${x.l || tr("ep.n", { n: x.e ?? "" })}`, x.on ? tr("ep.watching") : "", x.on, () => { if (!x.on) castCommand("ep", i, rev); }, locked || x.off));
    });
  } else if (o && v.kind === "speed") {
    out.push(...SPEEDS.map((n) => castOpt(n === 1 ? tr("pl.normal") : `${n}×`, "", Math.abs((o.speed || 1) - n) < 0.01, () => castCommand("speed", n), locked)));
  }
  put(v.list, ...out);
  if (keep) v.list.scrollTop = keep;
  else requestAnimationFrame(() => v.list.querySelector(".cast-opt.on")?.scrollIntoView({ block: "center" }));
  const btns = [...v.list.querySelectorAll("button:not([disabled])")];
  if (focus >= 0) (v.list.querySelectorAll("button")[focus] || btns[0])?.focus({ preventScroll: true });
  else if (!TOUCH && !v.box.contains(document.activeElement)) (v.list.querySelector(".cast-opt.on:not([disabled])") || btns[0] || $(".btn.primary", v.box))?.focus({ preventScroll: true });
}

function paintCastPanel() {
  const box = cast.panel;
  if (!box?.isConnected) return;
  const ui = box._ui;
  const s = cast.state;
  if (s?.poster && ui.poster.getAttribute("src") !== s.poster) ui.poster.src = s.poster;
  ui.poster.hidden = !s?.poster;
  ui.title.textContent = s?.title || "";
  ui.status.textContent = !cast.ws ? tr("cast.reconnect") : s ? "" : tr("cast.idle", { name: cast.targetName });
  ui.play.innerHTML = s?.paused ? ICON.play : ICON.pause;
  ui.play.setAttribute("aria-label", s?.paused ? tr("pl.play") : tr("pl.pause"));
  ui.play.disabled = !s;
  ui.seek.disabled = !s;
  paintCastMore(ui);
  if (!box._dragging) {
    const t = castTime();
    ui.seek.max = String(Math.max(1, Math.round(s?.duration || 0)));
    ui.seek.value = String(Math.round(t));
    ui.time.textContent = `${secs(t)} / ${secs(s?.duration)}`;
  }
}

function paintCast() {
  if (pl.ui?.cast) pl.ui.cast.hidden = !castOk();
  if (pl.menu === "more") renderMenu();
  castPickList();
  if (pl.ui?.actions && TOUCH) fitActions();
  paintCastPanel();
  const want = !!cast.target && !cast.panel && !pl.open;
  if (!want) { cast.chip?.remove(); cast.chip = null; return; }
  const text = cast.state?.title ? tr("cast.chip", { title: cast.state.title }) : tr("cast.on", { name: cast.targetName });
  if (!cast.chip) {
    cast.chip = h("button", { class: "cast-chip focusable", onclick: () => castPanel() }, h("span", { html: ICON.tv }), h("span", { class: "cast-chip-text" }));
    document.body.append(cast.chip);
  }
  $(".cast-chip-text", cast.chip).textContent = text;
}

function roomFromUrl() {
  if (TAURI) return null;
  const q = new URLSearchParams(location.search);
  const code = String(q.get("room") || "").trim().toUpperCase();
  if (!q.has("room")) return null;
  q.delete("room");
  const rest = q.toString();
  history.replaceState(history.state, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
  return ROOM_CODE_RE.test(code) ? code : "";
}

function roomSaved() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem("wistv.room") || "null"); } catch (e) {}
  if (!(saved && typeof saved === "object" && ROOM_CODE_RE.test(String(saved.code)) && typeof saved.name === "string" && saved.name)) return null;
  return { code: saved.code, key: typeof saved.key === "string" ? saved.key : null, name: saved.name, pw: roomPwOk(saved.pw) ? saved.pw : null };
}

function roomResume(invite) {
  const saved = roomSaved();
  if (invite != null && invite !== saved?.code) { joinRoom(invite); return; }
  if (saved) roomStart(saved);
}

function plFocus() {
  const a = document.activeElement;
  return a && a !== document.body && pl.ui?.root.contains(a) ? a : null;
}

function plPool() {
  const box = pl.menu ? pl.ui.menu : pl.ui.root;
  return [...box.querySelectorAll("button, input[type=range]")].filter((el) => visible(el) && (pl.menu || !pl.ui.menu.contains(el)));
}

function plFocusStart() {
  const pool = plPool();
  const items = pool.filter((el) => el.classList.contains("pl-item") || el.type === "range");
  (pl.menu ? items.find((el) => el.classList.contains("on")) || items[0] || pool[0] : pool.includes(pl.ui.play) ? pl.ui.play : pool[0])?.focus();
}

function tvPlayerKey(e) {
  const k = e.key;
  const dirs = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d" };
  const cur = plFocus();
  if (dirs[k]) {
    if (!cur && !pl.menu && (k === "ArrowLeft" || k === "ArrowRight")) return false;
    wake();
    if (cur?.type === "range" && (k === "ArrowLeft" || k === "ArrowRight")) return true;
    e.preventDefault();
    if (!cur) plFocusStart();
    else moveFocus(dirs[k], plPool());
    return true;
  }
  if (k === "Enter") {
    wake();
    if (!cur) { e.preventDefault(); togglePause(); }
    return true;
  }
  return false;
}

function playerKey(e) {
  if (e.target instanceof HTMLInputElement && e.target.type !== "range") return false;
  if (TV_APP && tvPlayerKey(e)) return true;
  const k = e.key;
  const handled = () => { e.preventDefault(); wake(); return true; };
  if (k === " " || k === "k" || k === "K" || k === "MediaPlayPause") { togglePause(); return handled(); }
  if (k === "ArrowLeft" || k === "j" || k === "J") { seekBy(e.shiftKey ? -60 : -10); return handled(); }
  if (k === "ArrowRight" || k === "l" || k === "L") { seekBy(e.shiftKey ? 60 : 10); return handled(); }
  if (k === "ArrowUp") { setVolume(Math.round((pl.s.volume ?? 100) + 5)); return handled(); }
  if (k === "ArrowDown") { setVolume(Math.round((pl.s.volume ?? 100) - 5)); return handled(); }
  if (k === "f" || k === "F") { toggleFullscreen(); return handled(); }
  if ((k === "i" || k === "I") && pl.miniOk) { setMini(!pl.mini); return handled(); }
  if (k === "z" || k === "Z") { setFill(nextFill(), true); return handled(); }
  if (k === "m" || k === "M") { cmd("cycle", "mute"); return handled(); }
  if (k === "n" || k === "N" || k === "MediaTrackNext") { playNext(false); return handled(); }
  if (isTvCtx() && (k === "ChannelUp" || k === "PageDown")) { zapChannel(1); return handled(); }
  if (isTvCtx() && (k === "ChannelDown" || k === "PageUp" || k === "MediaTrackPrevious")) { zapChannel(-1); return handled(); }
  if (k === "c" || k === "C") { toggleMenu("tracks"); return handled(); }
  if ((k === "e" || k === "E") && !pl.ui.eps.hidden) { toggleMenu("episodes"); return handled(); }
  if (k === "s" || k === "S") { toggleMenu("sources"); return handled(); }
  if ((k === "d" || k === "D") && TAURI) { toggleMenu("stats"); return handled(); }
  if (k === "w" || k === "W") { roomMenu(); return handled(); }
  if (k === "Escape") {
    if (pl.menu) toggleMenu(null);
    else if (pl.fs) toggleFullscreen();
    else closePlayer();
    return handled();
  }
  if (k === "Backspace") { closePlayer(); return handled(); }
  if (k === "Enter") return handled();
  return false;
}

function renderGridPage(view, title, items, emptyText) {
  document.body.classList.add("dim");
  const grid = h("div", { class: "grid" }, items.map((m) => card(m, "poster")));
  view.append(h("div", { class: "page plain" }, h("h1", {}, title), items.length ? grid : h("div", { class: "empty" }, emptyText)));
  $(".grid .card")?.focus({ preventScroll: true });
}

async function renderLibrary(view) {
  await refreshLibrary();
  const items = libItems()
    .sort((a, b) => String(b._mtime || "").localeCompare(String(a._mtime || "")))
    .map((i) => ({ id: i._id, type: i.type, name: i.name, poster: i.poster }));
  renderGridPage(view, tr("nav.library"), items, app.user ? tr("lib.empty") : tr("lib.login"));
}

const WIDE = window.matchMedia("(min-width: 1100px)");

const TV_FRESH_MS = 15 * 60 * 1000;
const TV_MAX = 2000;

function tvCatalogs() {
  return discoverCatalogs().filter((c) => c.cat.type === "tv" && !c.genreRequired);
}

async function tvChannels(c, refresh = false) {
  const key = `tv:${c.key}`;
  const hit = cacheGet(key);
  if (!refresh && hit && Array.isArray(hit.v) && Date.now() - hit.at < TV_FRESH_MS) return hit.v;
  const out = [];
  const seen = new Set();
  while (out.length < TV_MAX) {
    const extra = out.length ? [["skip", String(out.length)]] : [];
    const list = await call("catalog", { url: c.addon.transportUrl, kind: "tv", id: c.cat.id, extra });
    const fresh = (list || []).filter((m) => m?.id && !seen.has(m.id));
    fresh.forEach((m) => seen.add(m.id));
    out.push(...fresh.map((m) => ({ ...light(m), group: (m.genres || m.genre || [])[0] || "" })));
    if (!fresh.length || !c.pages) break;
  }
  cacheSet(key, out);
  return out;
}

const tvState = { list: [] };
const isTvCtx = (c = pl.ctx) => c?.m?.type === "tv";

function tvNeighbour(dir) {
  const list = tvState.list;
  if (!isTvCtx() || list.length < 2) return null;
  const i = list.findIndex((x) => x.id === pl.ctx.m.id);
  return i < 0 ? null : list[(i + dir + list.length) % list.length];
}

async function playChannel(m, { fromPlayer = false, tile = null } = {}) {
  if (fromPlayer && roomLocked()) return;
  const meta = { ...m, type: "tv" };
  let session = null;
  if (fromPlayer) {
    srcTimeSave(true);
    session = ++pl.session;
    pl.held = true;
    call("player_stop", { keep: true }).catch(() => {});
    pl.menu = null;
    renderMenu();
    pl.ui.root.classList.add("loading");
    document.body.classList.remove("see-through", "ext-video");
    pl.s = { ...pl.s, loaded: false };
    pl.reveal = null;
    pl.ui.title.textContent = m.name;
    pl.ui.sub.textContent = m.group || tr("nav.tv");
    paintState();
  }
  tile?.classList.add("busy");
  const e = await watchStreams("tv", m.id, () => {});
  tile?.classList.remove("busy");
  if (fromPlayer && pl.session !== session) return;
  const playable = loadedGroups(e).flatMap((g) => g.streams.filter((x) => x.url || x.infoHash).map((stream) => ({ stream, addon: g.addon })));
  if (playable.length === 1 || (fromPlayer && playable.length)) {
    startPlayback(meta, m.id, m.name, playable[0].stream, 0, playable[0].addon);
    return;
  }
  if (fromPlayer) closePlayer(false);
  openStreams(meta, m.id, m.name);
}

const zapChannel = (dir) => { const m = tvNeighbour(dir); if (m) playChannel(m, { fromPlayer: true }); };

function renderChannels(box) {
  const c = pl.ctx;
  box.className = "pl-menu episodes sources channels";
  const list = h("div", { class: "pl-eps" });
  let group = null;
  for (const m of tvState.list) {
    const g = m.group || tr("tv.other");
    if (g !== group) { group = g; list.append(h("div", { class: "pl-src-group" }, g)); }
    const on = m.id === c.m.id;
    const logo = h("span", { class: "pl-ch-logo" });
    logo.append(image(m.logo || m.poster, m.name, () => logo.append(h("b", {}, String(m.name || "?").slice(0, 2).toUpperCase()))));
    list.append(h("button", { class: `pl-src pl-ch ${on ? "on" : ""}`, tabindex: "-1", onclick: () => { if (on) toggleMenu(null); else playChannel(m, { fromPlayer: true }); } },
      logo, h("div", {}, h("b", {}, m.name), h("small", {}, on ? tr("ep.watching") : g))));
    const data = pl.sources;
    if (on && data?.vid === c.vid && data.groups) {
      const alts = data.groups.flatMap((gr) => gr.streams.map((st) => ({ st, addon: gr.addon })));
      if (alts.length > 1) {
        list.append(h("div", { class: "pl-ch-alts" }, alts.map(({ st, addon }) => {
          const cur = sameStream(st, c.stream);
          return h("button", { class: `pl-mini ${cur ? "on" : ""}`, tabindex: "-1", title: (st.title || "").split("\n")[0], onclick: () => { if (!cur) startPlayback(c.m, c.vid, c.label, st, 0, addon); } }, (st.name || addon).split("\n")[0]);
        })));
      }
    }
  }
  const keep = box.querySelector(".pl-eps")?.scrollTop;
  put(box, h("h4", {}, tr("tv.channels")), list);
  if (keep != null) list.scrollTop = keep;
  else requestAnimationFrame(() => list.querySelector(".pl-ch.on")?.scrollIntoView({ block: "center" }));
}

function tvTile(m, list) {
  const art = h("div", { class: "tv-logo" });
  const initials = h("span", { class: "tv-initials" }, String(m.name || "?").replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 4).toUpperCase() || "TV");
  art.append(image(m.logo || m.poster, m.name, () => art.append(initials)));
  const el = h("button", { class: "tv-tile focusable", title: m.name },
    art, h("span", { class: "tv-live" }, h("i"), tr("tv.live")),
    h("span", { class: "tv-name" }, m.name),
    m.group ? h("span", { class: "tv-group" }, m.group) : null);
  el.addEventListener("click", () => { tvState.list = list || [m]; playChannel(m, { tile: el }); });
  return el;
}

function renderTv(view, params = {}) {
  document.body.classList.add("dim");
  const page = h("div", { class: "page plain tv-page" });
  view.append(page);
  const sources = tvCatalogs();
  const head = h("div", { class: "tv-head" },
    h("div", {}, h("h1", { class: "tv-title" }, tr("nav.tv")), h("p", { class: "tv-sub" }, tr("tv.sub"))));
  page.append(head);
  if (!sources.length) {
    page.append(h("div", { class: "tv-empty" },
      h("div", { class: "tv-empty-icon", html: ICON.tv }),
      h("h2", {}, tr("tv.empty")),
      h("p", {}, tr("tv.emptyHint")),
      h("button", { class: "btn primary focusable", onclick: () => go("addons") }, tr("tv.openAddons"))));
    return;
  }

  const saved = pref("tv", {}) || {};
  const state = { group: params.group ?? saved.group ?? "", q: "" };
  const search = h("input", { class: "tv-search focusable", type: "search", placeholder: tr("tv.search"), "aria-label": tr("tv.search"), autocomplete: "off", spellcheck: "false" });
  head.append(search);
  const pills = h("div", { class: "tv-groups" });
  const body = h("div", { class: "tv-body" }, h("div", { class: "spinner", style: "margin:80px auto" }));
  page.append(pills, body);

  let channels = [];
  const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const groups = () => [...new Set(channels.map((m) => m.group || tr("tv.other")))];
  const draw = () => {
    const gs = groups();
    if (state.group && !gs.includes(state.group)) state.group = "";
    put(pills, ...["", ...gs].map((g) => h("button", {
      class: `pill focusable ${g === state.group ? "on" : ""}`,
      onclick: () => { state.group = g; setPref("tv", { group: g }); draw(); },
    }, g || tr("common.all"), h("small", {}, String(g ? channels.filter((m) => (m.group || tr("tv.other")) === g).length : channels.length)))));
    const q = fold(state.q.trim());
    const list = channels.filter((m) => (!state.group || (m.group || tr("tv.other")) === state.group) && (!q || fold(m.name).includes(q)));
    if (!list.length) { put(body, h("div", { class: "empty" }, q ? tr("tv.noMatch") : tr("tv.noneInList"))); return; }
    if (state.group || q) { put(body, h("div", { class: "tv-grid" }, ...list.map((m) => tvTile(m, list)))); return; }
    const order = gs.flatMap((g) => list.filter((m) => (m.group || tr("tv.other")) === g));
    put(body, ...gs.map((g) => {
      const inG = order.filter((m) => (m.group || tr("tv.other")) === g);
      return inG.length ? h("section", { class: "tv-section" },
        h("div", { class: "tv-section-head" }, h("h2", {}, g), h("span", {}, tr("tv.count", { n: inG.length }))),
        h("div", { class: "tv-grid" }, ...inG.map((m) => tvTile(m, order)))) : null;
    }).filter(Boolean));
  };
  search.addEventListener("input", () => { state.q = search.value; draw(); });

  (async () => {
    const lists = await Promise.all(sources.map((c) => tvChannels(c).catch(() => [])));
    if (!view.contains(page)) return;
    const seen = new Set();
    channels = lists.flat().filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
    if (!channels.length) { put(body, h("div", { class: "empty" }, tr("tv.loadFail"))); put(pills, ); return; }
    draw();
  })();
}

function discoverCatalogs() {
  const out = [];
  for (const addon of app.addons) {
    for (const cat of addon.manifest.catalogs || []) {
      const extras = cat.extra || [];
      const required = [...extras.filter((e) => e.isRequired).map((e) => e.name), ...(cat.extraRequired || [])];
      if (required.some((n) => n !== "genre")) continue;
      const genres = (extras.find((e) => e.name === "genre")?.options || cat.genres || []).filter((g) => typeof g === "string" && g);
      const genreRequired = required.includes("genre");
      if (genreRequired && !genres.length) continue;
      const pages = extras.some((e) => e.name === "skip") || (cat.extraSupported || []).includes("skip");
      out.push({ addon, cat, key: `${addon.transportUrl}|${cat.type}|${cat.id}`, genres, genreRequired, pages });
    }
  }
  return out;
}

function renderDiscover(view, params = {}) {
  document.body.classList.add("dim");
  const page = h("div", { class: "page plain discover" });
  view.append(page);
  const all = discoverCatalogs();
  if (!all.length) { page.append(h("div", { class: "empty" }, tr("dm.empty"))); return; }

  let saved = {};
  saved = pref("discover", {}) || {};
  const types = [...new Set(all.map((c) => c.cat.type))];
  const asked = types.includes(params.type);
  const want = asked ? params.type : saved.type;
  const same = !asked || want === saved.type;
  const state = {
    type: types.includes(want) ? want : types.includes("movie") ? "movie" : types[0],
    key: asked && params.key ? params.key : same ? saved.key : undefined,
    genre: asked && params.genre != null ? params.genre : same ? saved.genre || "" : "",
  };

  const select = (label) => h("select", { class: "dc-select focusable", "aria-label": label });
  const selType = select(tr("dm.type"));
  const selCat = select(tr("dm.catalog"));
  const selGenre = select(tr("dm.genre"));
  const grid = h("div", { class: "grid dc-grid" });
  const more = h("div", { class: "dc-more" });
  const panel = h("aside", { class: "dc-panel" });
  page.append(
    h("div", { class: "dc-filters" }, selType, selCat, selGenre),
    h("div", { class: "dc-body" }, h("div", { class: "dc-main" }, grid, more), panel));

  const option = (value, label, on) => { const o = h("option", { value }, label); o.selected = on; return o; };
  let cur = null;
  const fill = () => {
    put(selType, ...types.map((t) => option(t, typeLabel(t) || t, t === state.type)));
    const cats = all.filter((c) => c.cat.type === state.type);
    if (!cats.some((c) => c.key === state.key)) state.key = cats[0].key;
    put(selCat, ...cats.map((c) => option(c.key, `${catName(c.addon, c.cat)} · ${c.addon.manifest.name}`, c.key === state.key)));
    cur = cats.find((c) => c.key === state.key);
    if (!cur.genres.includes(state.genre)) state.genre = cur.genreRequired ? cur.genres[0] : "";
    put(selGenre, ...(cur.genreRequired ? [] : [option("", tr("dm.allGenres"), !state.genre)]), ...cur.genres.map((g) => option(g, g, g === state.genre)));
    selGenre.hidden = !cur.genres.length;
    setPref("discover", { ...state });
  };

  let token = 0;
  let items = [];
  let seen = new Set();
  let done = false;
  let busy = false;
  let picked = null;

  const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) loadPage(token); }, { rootMargin: "800px" });
  const recheck = () => { io.unobserve(more); if (!done) io.observe(more); };

  const loadPage = async (my) => {
    if (busy || done || my !== token) return;
    busy = true;
    put(more, h("div", { class: "spinner small" }));
    const extra = [];
    if (state.genre) extra.push(["genre", state.genre]);
    if (items.length) extra.push(["skip", String(items.length)]);
    try {
      const list = await call("catalog", { url: cur.addon.transportUrl, kind: cur.cat.type, id: cur.cat.id, extra });
      if (my !== token) return;
      const fresh = (list || []).filter((m) => m?.id && !seen.has(m.id));
      fresh.forEach((m) => seen.add(m.id));
      if (!fresh.length || !cur.pages) done = true;
      if (!items.length) put(grid, );
      items.push(...fresh);
      grid.append(...fresh.map(discoverCard));
      if (!items.length) put(grid, h("div", { class: "empty" }, tr("disc.emptyCat")));
      else if (!picked && WIDE.matches) pick(items[0], grid.firstElementChild, false);
    } catch (e) {
      if (my !== token) return;
      done = true;
      if (!items.length) put(grid, h("div", { class: "empty" }, String(e)));
    } finally {
      if (my === token) { busy = false; put(more, ); recheck(); }
    }
  };

  const restart = () => {
    token++;
    items = [];
    seen = new Set();
    done = false;
    busy = false;
    picked = null;
    put(grid, ...skeletonRow("poster", 12));
    put(panel, );
    page.classList.remove("has-pick");
    view.scrollTo({ top: 0 });
    loadPage(token);
  };

  function discoverCard(m) {
    const el = card(m, "poster", {
      onClick: () => {
        if (!WIDE.matches || picked?.id === m.id) go("detail", { kind: m.type, id: m.id });
        else pick(m, el, true);
      },
    });
    el.addEventListener("focus", () => { if (WIDE.matches && el.matches(":focus-visible")) pick(m, el, false); });
    return el;
  }

  function pick(m, el, fromTap) {
    picked = m;
    $$(".card.picked", grid).forEach((c) => c.classList.remove("picked"));
    el?.classList.add("picked");
    page.classList.add("has-pick");
    paintPanel(m);
    app.metaCache = app.metaCache || new Map();
    const key = `${m.type}:${m.id}`;
    const have = app.metaCache.get(key);
    if (have) { paintPanel(have); return; }
    call("meta", { kind: m.type, id: m.id })
      .then((full) => { trimMap(touchMap(app.metaCache, key, full) && app.metaCache, META_KEEP); if (picked === m && panel.isConnected) paintPanel({ ...m, ...full }); })
      .catch(() => {});
    if (fromTap) panel.scrollTop = 0;
  }

  function chips(title, list) {
    const names = (list || []).filter(Boolean).slice(0, 8);
    return names.length ? h("div", { class: "dc-chips" }, h("h5", {}, title), h("div", {}, names.map((n) => h("span", { class: "dc-chip" }, n)))) : null;
  }

  function paintPanel(m) {
    const libBtn = h("button", { class: "btn focusable dc-icon", title: tr("nav.library") });
    const sync = () => {
      const on = inLibrary(m.id);
      libBtn.innerHTML = on ? ICON.check : ICON.plus;
      libBtn.title = on ? tr("disc.unlib") : tr("disc.lib");
    };
    sync();
    libBtn.addEventListener("click", async () => {
      try {
        const now = await call("library_toggle", { meta: { id: m.id, name: m.name, type: m.type, poster: m.poster } });
        await refreshLibrary();
        sync();
        toast(now ? tr("det.added") : tr("det.removed"));
      } catch (e) { toast(e, true); }
    });
    const facts = [m.runtime, yearOf(m), m.imdbRating ? `IMDb ${m.imdbRating}` : ""].filter(Boolean);
    put(panel, 
      titleBlock(m, "dc-title"),
      facts.length ? h("div", { class: "dc-facts" }, facts.map((f) => h("span", { class: f.startsWith("IMDb") ? "imdb" : "" }, f))) : null,
      m.description ? h("p", { class: "dc-desc" }, m.description) : null,
      chips(tr("dm.genre"), m.genres || m.genre),
      chips(tr("det.cast"), m.cast),
      chips(tr("det.director"), m.director),
      chips(tr("det.writer"), m.writer),
      h("div", { class: "dc-actions" },
        libBtn,
        h("button", { class: "btn focusable", html: `${ICON.info}<span>${tr("det.details")}</span>`, onclick: () => go("detail", { kind: m.type, id: m.id }) }),
        h("button", { class: "btn primary focusable", html: `${ICON.play}<span>${tr("det.play")}</span>`, onclick: () => go("detail", { kind: m.type, id: m.id, autoplay: true }) })));
    showArt(m);
  }

  selType.addEventListener("change", () => { state.type = selType.value; state.key = null; state.genre = ""; fill(); restart(); });
  selCat.addEventListener("change", () => { state.key = selCat.value; state.genre = ""; fill(); restart(); });
  selGenre.addEventListener("change", () => { state.genre = selGenre.value; fill(); restart(); });

  fill();
  restart();
}

let addonsAt = 0;
const addonKey = (list) => JSON.stringify((list || []).map((a) => a.transportUrl));
async function syncAddons(maxAge) {
  if (!TAURI || Date.now() - addonsAt < maxAge) return false;
  addonsAt = Date.now();
  try {
    const list = await call("addons", { refresh: true });
    const changed = addonKey(list) !== addonKey(app.addons);
    app.addons = list;
    return changed;
  } catch (e) { return false; }
}

const searchHistory = () => { const v = pref("searches", []); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; };
const saveSearches = (list) => setPref("searches", list.slice(0, 10));
function rememberSearch(term) {
  const t = String(term || "").trim();
  if (t.length < 2) return;
  saveSearches([t, ...searchHistory().filter((x) => x.toLowerCase() !== t.toLowerCase())]);
}

function renderSearch(view, { q = "" } = {}) {
  document.body.classList.add("dim");
  const input = h("input", { placeholder: tr("search.ph"), value: q, spellcheck: "false" });
  const results = h("div");
  view.append(h("div", { class: "page plain" }, h("div", { class: "search-box", html: ICON.search }, input), results));
  input.focus();
  let timer, token = 0;
  const run = () => {
    const term = input.value.trim();
    const mine = ++token;
    if (app.stack.length) app.stack[app.stack.length - 1].params = { q: term };
    if (term.length < 2) { showHistory(); return; }
    const cats = catalogsOf(null, { search: true });
    if (!cats.length) { put(results, h("div", { class: "empty" }, tr("search.noAddon"))); return; }
    put(results, ...cats.map(({ addon, cat }) =>
      shelf(`${typeLabel(cat.type) || cat.type}`, `${catName(addon, cat)} · ${addon.manifest.name}`, "poster",
        async () => (mine === token ? call("catalog", { url: addon.transportUrl, kind: cat.type, id: cat.id, extra: [["search", term]] }) : []),
        { eager: true })));
  };
  const showHistory = () => {
    const list = searchHistory();
    if (!list.length) { put(results, h("div", { class: "empty" }, tr("search.min"))); return; }
    const pick = (t) => { input.value = t; clearTimeout(timer); rememberSearch(t); run(); };
    const drop = (t) => { saveSearches(searchHistory().filter((x) => x !== t)); showHistory(); };
    put(results, h("div", { class: "search-history" },
      h("div", { class: "sh-head" }, h("h3", {}, tr("search.recent")), h("button", { class: "link focusable", onclick: () => { saveSearches([]); showHistory(); } }, tr("search.clear"))),
      ...list.map((t) => h("div", { class: "sh-row" },
        h("button", { class: "sh-term focusable", onclick: () => pick(t) }, h("span", { html: ICON.search }), h("span", {}, t)),
        h("button", { class: "sh-x focusable", title: tr("common.delete"), "aria-label": tr("search.remove", { q: t }), html: ICON.close, onclick: () => drop(t) })))));
  };
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 450); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(timer); rememberSearch(input.value); run(); } });
  results.addEventListener("click", (e) => { if (input.value.trim().length >= 2 && e.target.closest(".card, a, button") && !e.target.closest(".search-history")) rememberSearch(input.value); }, true);
  run();
  syncAddons(60000).then((changed) => { if (changed && input.isConnected) run(); });
}

function togetherPanel() {
  return h("div", { class: "panel" }, h("h3", {}, tr("tg.title")),
    h("p", { class: "hint" }, inRoom()
      ? tr(room.host ? "tg.inRoomHost" : "tg.inRoom", { code: room.code })
      : tr("tg.intro")),
    h("div", { style: "display:flex;gap:12px;flex-wrap:wrap;margin-top:12px" },
      inRoom()
        ? h("button", { class: "btn primary focusable", onclick: () => roomPanel() }, tr("tg.open"))
        : h("button", { class: "btn primary focusable", onclick: () => joinRoom("") }, tr("tg.joinByCode"))));
}

function togetherBody() {
  const step = (n, title, text) => h("div", { class: "tg-step" }, h("b", {}, String(n)), h("div", {}, h("strong", {}, title), h("span", {}, text)));
  const status = inRoom()
    ? h("div", { class: "panel tg-live" },
        h("div", { class: "tg-code" }, h("span", {}, tr("tg.room")), h("b", {}, room.code)),
        h("p", { class: "hint" }, !room.online ? tr("tg.connecting")
          : tr("tg.members", { n: room.members.length || 1 }) + (room.host ? tr("tg.youHost") : tr("tg.hostIs", { name: roomHostName() }))),
        h("div", { class: "tg-actions" }, h("button", { class: "btn primary focusable", onclick: () => roomPanel() }, tr("tg.open"))))
    : h("div", { class: "panel tg-join" },
        h("h3", {}, tr("tg.joinTitle")),
        h("p", { class: "hint" }, tr("tg.joinHint")),
        h("div", { class: "tg-actions" }, h("button", { class: "btn primary focusable", onclick: () => joinRoom("") }, tr("tg.enterCode"))));
  const how = h("div", { class: "panel" }, h("h3", {}, tr("tg.newRoom")),
    step(1, tr("tg.step1"), tr("tg.step1Text")),
    step(2, tr("tg.step2"), tr("tg.step2Text")),
    step(3, tr("tg.step3"), tr("tg.step3Text")));
  return [status, how];
}

function renderTogether(view) {
  document.body.classList.add("dim");
  view.append(h("div", { class: "page plain together" }, h("h1", {}, tr("tg.title")), h("div", { id: "together-body" }, ...togetherBody())));
}

function paintNav() {
  $("#dock .dock-btn[data-route=together]")?.classList.toggle("live", inRoom());
  const body = $("#together-body");
  if (body) put(body, ...togetherBody());
}

function discoverMenu(chip) {
  const open = $(".chip-menu");
  if (open) { open.remove(); chip.setAttribute("aria-expanded", "false"); return; }
  const all = discoverCatalogs();
  const types = [...new Set(all.map((c) => c.cat.type))].sort((a, b) => (a === "movie" ? -1 : b === "movie" ? 1 : a === "series" ? -1 : b === "series" ? 1 : 0));
  const saved = pref("discover", {}) || {};
  const cur = app.stack[app.stack.length - 1];
  const from = cur?.route === "discover" ? { ...saved, ...cur.params } : saved;
  const sel = { type: types.includes(from.type) ? from.type : types[0], key: from.key, genre: from.genre || "" };
  const menu = h("div", { class: "chip-menu dc-menu", role: "dialog", "aria-label": tr("nav.discover") });
  const pill = (label, on, onclick) => h("button", { class: `dm-pill focusable${on ? " on" : ""}`, onclick }, label);
  const draw = () => {
    if (!types.length) { put(menu, h("div", { class: "chip-menu-h" }, tr("dm.empty"))); return; }
    const cats = all.filter((c) => c.cat.type === sel.type);
    if (!cats.some((c) => c.key === sel.key)) { sel.key = cats[0].key; sel.genre = ""; }
    const cat = cats.find((c) => c.key === sel.key);
    if (sel.genre && !cat.genres.includes(sel.genre)) sel.genre = "";
    const genres = [...(cat.genreRequired ? [] : [""]), ...cat.genres];
    put(menu,
      h("div", { class: "dm-sec" }, h("div", { class: "chip-menu-h" }, tr("dm.type")),
        h("div", { class: "dm-row" }, ...types.map((t) => pill(typeLabel(t) || t, t === sel.type, () => { sel.type = t; draw(); })))),
      h("div", { class: "dm-sec" }, h("div", { class: "chip-menu-h" }, tr("dm.catalog")),
        h("div", { class: "dm-row wrap" }, ...cats.map((c) => pill(`${catName(c.addon, c.cat)} · ${c.addon.manifest.name}`, c.key === sel.key, () => { sel.key = c.key; draw(); })))),
      genres.length > 1 || cat.genreRequired ? h("div", { class: "dm-sec" }, h("div", { class: "chip-menu-h" }, tr("dm.genre")),
        h("div", { class: "dm-genres" }, ...genres.map((g) => h("button", { class: `chip-item focusable${g === sel.genre ? " on" : ""}`, onclick: () => pick(g) }, g || tr("dm.allGenres"))))) : null,
      h("div", { class: "dm-foot" }, h("button", { class: "btn primary focusable", onclick: () => pick(cat.genreRequired ? sel.genre || cat.genres[0] : sel.genre) }, tr("dm.open"))));
  };
  const pick = (genre) => { close(); go("discover", { type: sel.type, key: sel.key, genre }); };
  draw();
  const r = chip.getBoundingClientRect();
  const dock = $("#dock");
  const bottom = dock && !dock.hidden && getComputedStyle(dock).display !== "none" ? dock.getBoundingClientRect().top - 10 : innerHeight - 12;
  menu.style.top = `${r.bottom + 8}px`;
  menu.style.maxHeight = `${Math.max(220, bottom - r.bottom - 8)}px`;
  document.body.append(menu);
  menu.style.left = `${Math.max(12, Math.min(r.left, innerWidth - menu.offsetWidth - 12))}px`;
  chip.setAttribute("aria-expanded", "true");
  const outside = (e) => { if (!menu.contains(e.target) && !chip.contains(e.target)) close(); };
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); chip.focus(); } };
  function close() {
    menu.remove();
    chip.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", key, true);
    removeEventListener("resize", close);
  }
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", key, true);
  addEventListener("resize", close);
  menu.querySelector(".dm-pill.on")?.focus({ preventScroll: true });
}

async function renderSettings(view) {
  document.body.classList.add("dim");
  const name = app.user?.fullname || app.user?.email || tr("set.guest");
  const account = h("div", { class: "panel" },
    h("h3", {}, tr("set.account")),
    h("div", { class: "account" },
      h("div", { class: "avatar" }, initial()),
      h("div", { class: "who" }, h("b", {}, name), h("span", {}, app.user ? tr("set.synced") : tr("set.guestMode"))),
      app.user
        ? h("div", { class: "row" }, h("button", { class: "btn focusable", onclick: () => linkEnter() }, tr("link.enter")), h("button", { class: "btn focusable", onclick: () => logout() }, tr("set.logout")))
        : h("button", { class: "btn primary focusable", onclick: () => go("login", {}, true) }, tr("set.login"))));
  const me = currentProfile();
  const people = app.user ? h("div", { class: "panel" }, h("h3", {}, tr("set.profiles")),
    h("div", { class: "account" },
      profileFace(me, "pf-face mid"),
      h("div", { class: "who" }, h("b", {}, profileName(me)),
        h("span", {}, app.profiles.list.length > 1 ? tr("set.profilesCount", { n: app.profiles.list.length }) : tr("set.profilesAdd"))),
      h("button", { class: "btn focusable", onclick: () => openProfiles({ manage: true }).then(() => { paintAvatar(); const cur = app.stack[app.stack.length - 1]; if (cur?.route === "settings") render(); }) }, tr("set.profilesManage")))) : null;
  const together = togetherPanel();
  const list = h("div", { class: "panel" }, h("h3", {}, tr("set.addons", { n: app.addons.length })),
    h("div", { style: "display:flex;gap:12px;align-items:center;flex-wrap:wrap" },
      h("button", { class: "btn primary focusable", onclick: () => go("addons") }, tr("set.addonsManage")),
      h("span", { class: "hint" }, tr("set.addonsHint"))));
  const help = h("div", { class: "panel" }, h("h3", {}, tr("set.controls")),
    h("div", { class: "hint" },
      tr("set.keysNav"), h("br"),
      tr("set.keysPlayer")));
  const pc = TAURI ? null : h("div", { class: "panel" }, h("h3", {}, tr("set.pc")));
  if (pc) {
    const status = h("div", { class: "pc-status" }, h("div", { class: "spinner small" }));
    const check = async (force) => {
      put(status, h("div", { class: "spinner small" }));
      let s = { linked: false, online: false };
      try { s = await call("server_status", { force }); } catch (e) {}
      const dot = h("i", { class: `pc-dot ${s.online ? "on" : ""}` });
      const msg = s.online
        ? tr("set.pcOn")
        : s.linked
          ? tr("set.pcSilent")
          : app.user
            ? tr("set.pcNone")
            : tr("set.pcLogin");
      put(status, dot, h("span", {}, msg));
    };
    pc.append(status, h("div", { style: "margin-top:14px" }, h("button", { class: "btn focusable", onclick: () => check(true) }, tr("set.pcRetry"))),
      h("p", { class: "hint" }, tr("set.pcHint")));
    check(false);
  }
  const ios = TAURI || LG_TV ? null : h("div", { class: "panel" }, h("h3", {}, tr("set.apps")),
    h("p", { class: "hint" }, tr("set.appsHint")),
    h("div", { class: "dl-list" }, ...APPS.map(([name, url, ext, note]) => h("div", { class: "dl-item" },
      h("div", {}, h("b", {}, name), h("span", {}, tr(note))),
      h("a", { class: "btn focusable", href: url, rel: "noopener" }, tr("set.appDownload", { ext }))))));
  const touchHelp = h("div", { class: "hint" }, tr("set.touch"));
  const subs = h("div", { class: "panel" }, h("h3", {}, tr("set.subs")));
  const own = app.user && hasProfiles() ? h("p", { class: "hint", style: "margin:-6px 0 18px" }, tr("set.subsOwn", { name: profileName(currentProfile()) })) : null;
  const paintSubs = () => put(subs, h("h3", {}, tr("set.subs")),
    h("p", { class: "hint" }, tr("set.subsHint")),
    h("div", { class: "pl-pick", style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" },
      SUB_LANGS.map(([code, label]) => h("button", { class: `btn focusable ${subLang === code ? "primary" : ""}`, onclick: () => { setSubLang(code); paintSubs(); } }, label ?? tr("set.subsOff")))));
  paintSubs();
  const audio = TAURI ? h("div", { class: "panel" }) : null;
  const paintAudio = () => audio && put(audio, h("h3", {}, tr("set.audio")),
    h("p", { class: "hint" }, tr("set.audioHint")),
    h("div", { class: "pl-pick", style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" },
      [[false, tr("set.audioStereo")], [true, tr("set.audioSurround")]].map(([on, label]) => h("button", { class: `btn focusable ${surroundOn() === on ? "primary" : ""}`, onclick: () => { setPref("surround", on); applyAudioLayout(); paintAudio(); } }, label))));
  paintAudio();
  const sharp = TAURI ? h("div", { class: "panel", hidden: true }) : null;
  const paintSharp = () => sharp && put(sharp, h("h3", {}, tr("set.sharp")),
    h("p", { class: "hint" }, tr("set.sharpHint")),
    h("div", { class: "pl-pick", style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" },
      UPSCALE_MODES.map((mode) => h("button", { class: `btn focusable ${upscaleMode() === mode ? "primary" : ""}`, onclick: () => { setPref("upscale", mode); applyUpscale(); paintSharp(); } }, tr(`set.sharp.${mode}`)))));
  if (sharp) call("upscale_modes").then(() => { sharp.hidden = false; paintSharp(); }, () => sharp.remove());
  const look = h("div", { class: "panel sub-look" });
  const preview = subPreview();
  const lookBody = h("div", { class: "sub-look-body" });
  const paintLook = () => {
    const keep = document.activeElement && lookBody.contains(document.activeElement) ? [...lookBody.querySelectorAll(".focusable")].indexOf(document.activeElement) : -1;
    put(lookBody, subStylePanel({ page: true, redraw: paintLook, changed: preview.paint }));
    preview.paint();
    if (keep >= 0) lookBody.querySelectorAll(".focusable")[keep]?.focus({ preventScroll: true });
  };
  put(look, h("h3", {}, tr("set.subStyle")), h("p", { class: "hint" }, tr("set.subStyleHint")), h("div", { class: "sub-look-grid" }, h("div", { class: "sub-look-stage" }, preview.box), lookBody));
  paintLook();
  const updates = updatePanel();
  const language = h("div", { class: "panel" }, h("h3", {}, tr("set.lang")),
    h("p", { class: "hint" }, tr("set.langHint")),
    h("div", { class: "pl-pick", style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" },
      LANGS.map(([code, label]) => h("button", { class: `btn focusable ${getLang() === code ? "primary" : ""}`, lang: code, onclick: () => chooseLang(code) }, label))));
  const version = h("p", { class: "hint", style: "margin-top:18px" });
  if (TAURI?.app?.getVersion) TAURI.app.getVersion().then((v) => { version.textContent = tr("set.version", { v }); }).catch(() => {});
  view.append(h("div", { class: "page plain" }, h("h1", {}, tr("set.title")), account, people, language, together, own, subs, audio, sharp, look, updates, ios, pc, list, TOUCH ? h("div", { class: "panel" }, h("h3", {}, tr("set.controls")), touchHelp) : help, version));
  $(".panel .btn")?.focus({ preventScroll: true });
}

const smallPoster = (u) => String(u).replace(/^(https:\/\/images\.metahub\.space\/poster\/)(?:medium|large)\//, "$1small/");

function watchWall(wall) {
  let n = 0;
  let slow = 0;
  let last = 0;
  const end = performance.now() + 3000;
  const tick = (t) => {
    if (!wall.isConnected) return;
    if (last) { n++; if (t - last > 25) slow++; }
    last = t;
    if (t < end) requestAnimationFrame(tick);
    else if (n && slow / n > 0.15) wall.classList.add("still");
  };
  requestAnimationFrame(tick);
}

async function loginUpdate(...fields) {
  if (!TAURI || upd.busy) return;
  let r = null;
  try { r = await call("ui_update", { apply: false }); } catch (e) { return; }
  if (r?.state !== "staged" || !fields[0].isConnected) return;
  upd.ready = r.v;
  if (fields.every((f) => !f.value)) {
    try { if ((await applyUiUpdate())?.state === "applied") return; } catch (e) {}
  }
  offerUpdate();
}

const QR_RAW = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const QR_ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const QR_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const QR_ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function qrMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function qrDivisor(degree) {
  const out = new Array(degree).fill(0);
  out[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      out[j] = qrMul(out[j], root);
      if (j + 1 < degree) out[j] ^= out[j + 1];
    }
    root = qrMul(root, 2);
  }
  return out;
}

function qrRemainder(data, divisor) {
  const out = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ out.shift();
    out.push(0);
    divisor.forEach((c, i) => { out[i] ^= qrMul(c, factor); });
  }
  return out;
}

function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let ver = 1;
  for (; ver <= 10; ver++) {
    const cap = (QR_RAW[ver] - QR_BLOCKS[ver] * QR_ECC[ver]) * 8;
    if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break;
  }
  if (ver > 10) throw new Error("qr: text too long");
  const cap = (QR_RAW[ver] - QR_BLOCKS[ver] * QR_ECC[ver]) * 8;
  const bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4);
  put(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  const raw = QR_RAW[ver], nb = QR_BLOCKS[ver], ecl = QR_ECC[ver];
  const shortN = nb - (raw % nb), shortLen = Math.floor(raw / nb);
  const div = qrDivisor(ecl);
  const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const dat = data.slice(k, k + shortLen - ecl + (i < shortN ? 0 : 1));
    k += dat.length;
    const ecc = qrRemainder(dat, div);
    if (i < shortN) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const words = [];
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= shortN) words.push(b[i]); });
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); }
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const al = QR_ALIGN[ver], last = al.length - 1;
  al.forEach((ax, i) => al.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = (mask) => {
    const d = mask;
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((d << 10) | rem) ^ 0x5412;
    const bit = (i) => ((f >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const v = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) { const b = ((v >>> i) & 1) === 1; const a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); }
  }
  let bi = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!fn[y][x] && bi < words.length * 8) { mod[y][x] = ((words[bi >>> 3] >>> (7 - (bi & 7))) & 1) === 1; bi++; }
    }
  }
  const masks = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const flip = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && masks[m](x, y)) mod[y][x] = !mod[y][x]; };
  const score = () => {
    let p = 0, dark = 0;
    const lines = [];
    for (let i = 0; i < size; i++) { lines.push(mod[i]); lines.push(mod.map((r) => r[i])); }
    const fin = [true, false, true, true, true, false, true];
    for (const line of lines) {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && line[i] === line[i - 1]) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      for (let i = 0; i + 7 <= size; i++) {
        if (!fin.every((v, k) => line[i + k] === v)) continue;
        const before = i >= 4 && [1, 2, 3, 4].every((k) => !line[i - k]);
        const after = i + 11 <= size && [7, 8, 9, 10].every((k) => !line[i + k]);
        if (before || after) p += 40;
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (mod[y][x]) dark++;
      if (x + 1 < size && y + 1 < size && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) p += 3;
    }
    const total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  };
  let best = 0, bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    flip(m); format(m);
    const s = score();
    if (s < bestScore) { bestScore = s; best = m; }
    flip(m);
  }
  flip(best); format(best);
  return mod;
}

function qrSvg(text) {
  const m = qrMatrix(text);
  const n = m.length, q = 4, all = n + q * 2;
  let d = "";
  m.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}" shape-rendering="crispEdges"><rect width="${all}" height="${all}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const LINK_API = ROOM_API.replace(/room\/$/, "link/");
const LINK_WS = LINK_API.replace(/^http/, "ws");
const LINK_RE = /^[A-HJ-NP-Z2-9]{8}$/;
const linkShow = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = LG_TV ? "LG TV" : /Android/.test(ua) ? (TV_APP ? "Android TV" : "Android") : /iPhone|iPad|iPod/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return [TAURI || LG_TV ? "WiS TV" : tr("link.browser"), os].filter(Boolean).join(" · ");
}

function linkCodeFromLink(link) {
  let u;
  try { u = new URL(String(link)); } catch (e) { return null; }
  let code = null;
  if (u.protocol === "wistv:") {
    const parts = `${u.host}${u.pathname}`.split("/").filter(Boolean);
    if (parts[0] === "link") code = parts[1];
  } else if (u.protocol === "https:" && u.host === "film.wis237.online") {
    code = /^\/link\/([^/]+)\/?$/.exec(u.pathname)?.[1] ?? u.searchParams.get("link");
  }
  code = String(code || "").trim().toUpperCase();
  return LINK_RE.test(code) ? code : null;
}

const linkFromLinks = (links) => (Array.isArray(links) ? links : []).map(linkCodeFromLink).find(Boolean) || null;

function linkAsk(device) {
  return new Promise((resolve) => {
    const done = (v) => { box.remove(); resolve(v); };
    const box = layer("edit room-dialog", () => done(false));
    box._back = () => done(false);
    put(box, h("div", { class: "pf-card" },
      h("h2", {}, tr("link.ask", { device })),
      h("p", { class: "hint" }, tr("link.askHint", { name: app.user?.email || app.user?.fullname || "" })),
      h("div", { class: "pf-row end" },
        h("button", { class: "btn focusable", onclick: () => done(false) }, tr("common.cancel")),
        h("button", { class: "btn primary focusable", onclick: () => done(true) }, tr("link.allow")))));
    $(".btn.primary", box).focus({ preventScroll: true });
  });
}

async function linkApprove(raw) {
  const code = String(raw || "").replace(/[\s-]/g, "").toUpperCase();
  if (!LINK_RE.test(code)) { toast(tr("link.badCode"), true); return false; }
  if (!app.user) { toast(tr("link.needLogin"), true); return false; }
  let info;
  try {
    const j = await (await fetch(`${LINK_API}${code}`)).json();
    if (j.error) { toast(serverText(j.error), true); return false; }
    info = j.result;
  } catch (e) { toast(tr("link.offline"), true); return false; }
  if (!(await linkAsk(info.device))) return false;
  try {
    const r = await call("link_approve", { code });
    toast(tr("link.done", { device: r?.device || info.device }));
    return true;
  } catch (e) {
    toast(/link_approve|not found|unknown/i.test(String(e)) ? tr("link.updateApp") : String(e), true);
    return false;
  }
}

function linkEnter() {
  const done = () => box.remove();
  const box = layer("edit room-dialog", done);
  box._back = done;
  const input = h("input", { class: "field room-code-in", maxlength: "9", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "ABCD-EFGH" });
  const go = async () => { if (await linkApprove(input.value)) done(); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  put(box, h("div", { class: "pf-card" },
    h("h2", {}, tr("link.enter")),
    h("p", { class: "hint" }, tr("link.enterHint")),
    input,
    h("div", { class: "pf-row end" },
      h("button", { class: "btn focusable", onclick: done }, tr("common.cancel")),
      h("button", { class: "btn primary focusable", onclick: go }, tr("common.next")))));
  input.focus({ preventScroll: true });
}

function qrLogin(onKey) {
  const img = h("div", { class: "qr-img", role: "img", "aria-label": tr("login.qrTitle") });
  const code = h("b", { class: "qr-code" });
  const note = h("p", { class: "qr-note" });
  const box = h("div", { class: "qr-login", hidden: true }, h("h3", {}, tr("login.qrTitle")), img, h("p", {}, tr("login.qrStep")), h("p", { class: "qr-alt" }, tr("login.qrAlt"), " ", code), note);
  let gen = 0, ws = null, timer = 0, ping = 0, pair = null, busy = false;
  const stop = () => { clearTimeout(timer); clearInterval(ping); const s = ws; ws = null; try { s?.close(); } catch (e) {} };
  const gone = () => gen > 0 && !box.isConnected;
  const connect = (my) => {
    if (my !== gen || gone()) { stop(); return; }
    clearInterval(ping);
    const sock = new WebSocket(`${LINK_WS}${pair.code}/ws?secret=${pair.secret}`);
    ws = sock;
    ping = setInterval(() => { if (gone()) { stop(); return; } try { sock.send("ping"); } catch (e) {} }, 25000);
    sock.onmessage = async (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m?.t !== "key" || typeof m.authKey !== "string" || my !== gen || busy) return;
      busy = true;
      note.textContent = tr("login.busy");
      try {
        await onKey(m.authKey);
        try { sock.send(JSON.stringify({ t: "got" })); } catch (x) {}
        gen++;
        stop();
      } catch (x) {
        note.textContent = String(x);
        busy = false;
        clearTimeout(timer);
        timer = setTimeout(() => fresh(), 3000);
      }
    };
    sock.onclose = (e) => {
      if (ws !== sock || my !== gen || busy) return;
      clearInterval(ping);
      if (gone()) return;
      clearTimeout(timer);
      if (e.code === 4404 || e.code === 4410 || Date.now() > pair.until) timer = setTimeout(() => fresh(), 0);
      else timer = setTimeout(() => connect(my), 2000);
    };
  };
  const fresh = async () => {
    stop();
    if (gone()) return;
    const my = ++gen;
    let c = null;
    try {
      const r = await fetch(`${LINK_API}create`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device: deviceLabel() }) });
      c = (await r.json())?.result || null;
    } catch (e) {}
    if (my !== gen || gone()) return;
    if (!c?.code || !c.secret || !LINK_RE.test(c.code)) { box.hidden = true; timer = setTimeout(() => fresh(), 15000); return; }
    pair = { code: c.code, secret: c.secret, until: Date.now() + Math.max(30000, (c.ttl || 600000) - 15000) };
    img.innerHTML = qrSvg(c.url || `https://film.wis237.online/link/${c.code}`);
    code.textContent = linkShow(c.code);
    note.textContent = "";
    box.hidden = false;
    timer = setTimeout(() => fresh(), pair.until - Date.now());
    connect(my);
  };
  fresh();
  return box;
}

async function renderLogin(view) {
  $("#topbar").hidden = true;
  document.body.classList.remove("dim");
  const wall = h("div", { class: "wall" });
  const email = h("input", { class: "field", type: "email", placeholder: tr("login.email"), autocomplete: "username" });
  const pass = h("input", { class: "field", type: "password", placeholder: tr("login.password"), autocomplete: "current-password" });
  const err = h("p", { class: "err" });
  const submit = h("button", { class: "btn primary focusable", type: "submit" }, tr("set.login"));
  const form = h("form", {}, email, pass, err, submit);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    submit.disabled = true;
    submit.textContent = tr("login.busy");
    try {
      app.user = await call("login", { email: email.value, password: pass.value });
      app.guest = false;
      await startSignedIn();
    } catch (x) {
      err.textContent = String(x);
      submit.disabled = false;
      submit.textContent = tr("set.login");
    }
  });
  const guest = h("button", { class: "link focusable", onclick: async () => { app.guest = true; loadPrefs(); await boot(); } }, tr("login.guest"));
  const together = h("button", { class: "link focusable", onclick: async () => { app.guest = true; loadPrefs(); await boot(); joinRoom(""); } }, tr("login.room"));
  const qr = TOUCH ? null : qrLogin(async (key) => {
    app.user = await call("login_key", { authKey: key });
    app.guest = false;
    await startSignedIn();
  });
  const card = h("div", { class: "login-card" },
    h("div", { class: "brand" }, h("span", { class: "brand-w" }, "WiS"), h("span", { class: "brand-tv" }, "TV")),
    h("p", {}, tr("login.intro")),
    form, guest, together,
    h("div", { class: "login-langs" }, ...LANGS.map(([code, label]) => h("button", { class: `link focusable${getLang() === code ? " on" : ""}`, lang: code, onclick: () => chooseLang(code) }, label))));
  view.append(h("div", { class: "login page" }, wall, qr ? h("div", { class: "login-pair" }, card, qr) : card));
  if (!TV_APP) email.focus({ preventScroll: true });
  loginUpdate(email, pass);
  startAutoUpdate();
  try {
    const addons = await web.addons();
    const cat = addons[0].manifest.catalogs.find((c) => c.type === "movie" && !(c.extra || []).some((e) => e.isRequired));
    const metas = await web.catalog({ url: addons[0].transportUrl, kind: cat.type, id: cat.id, extra: [] });
    const imgs = metas.filter((m) => m.poster).concat(metas.filter((m) => m.poster)).slice(0, 64).map((m) => h("img", { src: smallPoster(m.poster), alt: "", decoding: "async" }));
    put(wall, ...imgs);
    const ready = () => { if (!wall.isConnected) return; wall.classList.add("ready"); if (SEE_THROUGH || matchMedia("(prefers-reduced-motion: reduce)").matches) wall.classList.add("still"); else watchWall(wall); };
    Promise.race([Promise.allSettled(imgs.map((i) => i.decode())), new Promise((r) => setTimeout(r, 4000))]).then(ready);
  } catch (e) {}
}

function initial() {
  const n = app.user?.fullname || app.user?.email || "W";
  return n.trim()[0].toUpperCase();
}

const ROUTES = {
  login: renderLogin,
  home: (v) => renderBrowse(v, null),
  movie: (v) => renderBrowse(v, "movie"),
  series: (v) => renderBrowse(v, "series"),
  detail: renderDetail,
  library: renderLibrary,
  discover: renderDiscover,
  search: renderSearch,
  settings: renderSettings,
  calendar: renderCalendar,
  addons: renderAddons,
  together: renderTogether,
  tv: renderTv,
};

const TOP_ROUTES = ["home", "discover", "movie", "series", "tv", "calendar", "library", "addons", "search", "settings", "together"];

async function seriesMetas(onProgress) {
  const ids = libItems().filter((i) => i.type === "series").map((i) => i._id);
  app.metaCache = app.metaCache || new Map();
  const out = [];
  let next = 0, done = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      let m = app.metaCache.get(id);
      if (!m) {
        try { m = await call("meta", { kind: "series", id }); trimMap(touchMap(app.metaCache, id, m) && app.metaCache, META_KEEP); } catch (e) { m = null; }
      }
      done++;
      if (m) out.push(m);
      onProgress && onProgress(done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker));
  return out;
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function calEpisode(x, cls = "cal-ep") {
  const el = h("button", { class: `${cls} focusable`, title: `${x.m.name} · ${epName(x.v)}` },
    image(x.m.poster, x.m.name),
    h("div", {}, h("b", {}, x.m.name), h("span", {}, `${epShort(x.v)}${x.v.title || x.v.name ? " · " + (x.v.title || x.v.name) : ""}`)));
  el.addEventListener("click", () => go("detail", { kind: "series", id: x.m.id, video: x.v.id }));
  return el;
}

function monthTitle(year, month) {
  const s = formatDate(new Date(year, month, 1), { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function renderCalendar(view, params) {
  document.body.classList.add("dim");
  const now = new Date();
  const year = params.y ?? now.getFullYear();
  const month = params.mo ?? now.getMonth();
  const shift = (d) => { const t = new Date(year, month + d, 1); go("calendar", { y: t.getFullYear(), mo: t.getMonth() }); };
  const head = h("div", { class: "cal-head" },
    h("h1", {}, monthTitle(year, month)),
    h("div", { class: "cal-nav" },
      h("button", { class: "pill focusable", html: ICON.left, "aria-label": tr("cal.prev"), onclick: () => shift(-1) }),
      h("button", { class: "pill focusable", onclick: () => go("calendar", {}) }, tr("cal.today")),
      h("button", { class: "pill focusable", html: ICON.right, "aria-label": tr("cal.next"), onclick: () => shift(1) })));
  const body = h("div", {}, h("div", { class: "spinner" }));
  const page = h("div", { class: "page plain cal" }, head, body);
  view.append(page);
  $(".cal-nav .pill:nth-child(2)", page)?.focus({ preventScroll: true });
  if (!app.user) { put(body, h("div", { class: "empty" }, tr("cal.login"))); return; }
  await refreshLibrary();
  const status = h("p", { class: "hint", style: "text-align:center" });
  put(body, h("div", { class: "spinner" }), status);
  const metas = await seriesMetas((d, n) => { status.textContent = tr("cal.reading", { d, n }); });
  if (!view.contains(page)) return;
  if (!metas.length) { put(body, h("div", { class: "empty" }, tr("cal.empty"))); return; }
  const eps = metas.flatMap((m) => (m.videos || [])
    .filter((v) => v.released && (v.season ?? 0) > 0)
    .map((v) => ({ m, v, d: new Date(v.released) })))
    .filter((x) => !isNaN(x.d))
    .sort((a, b) => a.d - b.d || epSort(a.v, b.v));
  const byDay = new Map();
  for (const x of eps) {
    const k = dayKey(x.d);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(x);
  }
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h("div", { class: "cal-cell blank" }));
  for (let d = 1; d <= days; d++) {
    const date = new Date(year, month, d);
    const list = byDay.get(dayKey(date)) || [];
    const today = dayKey(date) === dayKey(now);
    cells.push(h("div", { class: `cal-cell ${today ? "today" : ""} ${list.length ? "has" : ""}` },
      h("div", { class: "cal-day" }, d),
      list.slice(0, 3).map((x) => calEpisode(x)),
      list.length > 3 ? h("div", { class: "cal-more" }, tr("cal.more", { n: list.length - 3 })) : null));
  }
  while (cells.length % 7) cells.push(h("div", { class: "cal-cell blank" }));
  const grid = h("div", { class: "cal-grid" }, WEEKDAYS.map((w) => h("div", { class: "cal-wd" }, w)), cells);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = eps.filter((x) => x.d >= start).slice(0, 24);
  const recent = eps.filter((x) => x.d < start && start - x.d <= 14 * 86400000).reverse().slice(0, 24);
  const listOf = (title, items) => items.length ? h("section", { class: "cal-list" }, h("h2", { class: "shelf-title" }, title),
    items.map((x) => h("div", { class: "cal-row" }, h("span", { class: "cal-date" }, formatDate(x.d, { weekday: "short", day: "2-digit", month: "2-digit" })), calEpisode(x, "cal-ep wide")))) : null;
  put(body, grid, h("div", { class: "cal-lists" }, listOf(tr("cal.upcoming"), upcoming), listOf(tr("cal.recent"), recent)));
}

const addonBase = (url) => String(url || "").replace(/\/manifest\.json$/, "").replace(/\/+$/, "");
const TYPE_FILTERS = [["", "common.all"], ["movie", "nav.movie"], ["series", "nav.series"], ["anime", "type.anime"], ["tv", "nav.tv"], ["channel", "type.channel"], ["other", "tv.other"]];

function scrollParent(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === "auto" || y === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

function addonRow(a, actions, grip = null) {
  const mf = a.manifest || {};
  const types = (mf.types || []).map((k) => typeLabel(k) || k).join(" · ");
  const res = (mf.resources || []).map((r) => (typeof r === "string" ? r : r.name)).filter(Boolean);
  const caps = [res.includes("stream") ? tr("src.title") : "", res.includes("catalog") || (mf.catalogs || []).length ? tr("dm.catalog") : "", res.includes("subtitles") ? tr("set.subs") : ""].filter(Boolean).join(" · ");
  const ph = h("div", { class: "ph" });
  const letter = () => { ph.textContent = (mf.name || "?")[0]; };
  if (mf.logo) ph.append(image(mf.logo, "", letter)); else letter();
  return h("div", { class: `addon${grip ? " sortable" : ""}` },
    grip,
    ph,
    h("div", { class: "addon-text" },
      h("b", {}, mf.name || a.transportUrl, mf.version ? h("span", { class: "ver" }, ` v${mf.version}`) : null),
      mf.description ? h("p", {}, mf.description) : null,
      types || caps ? h("small", {}, [types, caps].filter(Boolean).join("  ·  ")) : null),
    h("div", { class: "addon-actions" }, actions));
}

async function renderAddons(view) {
  document.body.classList.add("dim");
  const busy = async (btn, fn) => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await fn(); } catch (e) { toast(e, true); } finally { if (btn.isConnected) btn.disabled = false; }
  };
  const configure = (url) => call("open_url", { url: `${addonBase(url)}/configure` }).catch((e) => toast(e, true));
  const installedPanel = h("div", { class: "panel wide-panel" });
  const discoverList = h("div", { class: "addon-list" }, h("div", { class: "spinner" }));
  const input = h("input", { class: "field", placeholder: tr("addon.ph"), spellcheck: "false" });
  const installBtn = h("button", { class: "btn primary focusable" }, tr("addon.install"));
  const install = (url, btn) => busy(btn, async () => {
    app.addons = await call("addon_install", { url });
    const added = app.addons.find((a) => a.transportUrl === url.trim().replace(/^stremio:\/\//, "https://"));
    toast(tr("addon.installed", { name: added?.manifest?.name || "addon" }));
    input.value = "";
    drawInstalled();
    drawDiscover();
  });
  installBtn.addEventListener("click", () => input.value.trim() && install(input.value, installBtn));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) install(input.value, installBtn); });
  const installPanel = h("div", { class: "panel wide-panel" }, h("h3", {}, tr("addon.fromLink")),
    h("div", { class: "install-row" }, input, installBtn),
    h("p", { class: "hint" }, tr("addon.linkHint")));

  const drawInstalled = () => {
    const n = app.addons.length;
    put(installedPanel, h("h3", {}, tr("addon.installedCount", { n })),
      h("p", { class: "hint", style: "margin:-4px 0 6px" }, tr("addon.orderHint")),
      ...app.addons.map((a, i) => {
        const prot = a.flags?.protected === true;
        const mf = a.manifest || {};
        const acts = [];
        const up = h("button", { class: "pl-mini focusable", html: ICON.up, title: tr("addon.up"), disabled: i === 0 || null });
        const down = h("button", { class: "pl-mini focusable", html: ICON.down, title: tr("addon.down"), disabled: i === n - 1 || null });
        up.addEventListener("click", () => busy(up, async () => { app.addons = await call("addon_move", { url: a.transportUrl, delta: -1 }); drawInstalled(); }));
        down.addEventListener("click", () => busy(down, async () => { app.addons = await call("addon_move", { url: a.transportUrl, delta: 1 }); drawInstalled(); }));
        acts.push(up, down);
        const grip = h("span", { class: "addon-grip", html: ICON.grip, title: tr("addon.drag"), "aria-hidden": "true" });
        if (mf.behaviorHints?.configurable) acts.push(h("button", { class: "pl-mini focusable", html: ICON.cog, title: tr("addon.configure"), onclick: () => configure(a.transportUrl) }));
        if (prot) acts.push(h("span", { class: "tag" }, tr("common.default")));
        else {
          const rm = h("button", { class: "pill focusable danger" }, tr("addon.remove"));
          let armed = null;
          rm.addEventListener("click", () => {
            if (!armed) {
              rm.textContent = tr("addon.confirmRemove");
              armed = setTimeout(() => { armed = null; if (rm.isConnected) rm.textContent = tr("addon.remove"); }, 3500);
              return;
            }
            clearTimeout(armed);
            busy(rm, async () => {
              app.addons = await call("addon_remove", { url: a.transportUrl });
              toast(tr("addon.removed", { name: mf.name || "addon" }));
              drawInstalled();
              drawDiscover();
            });
          });
          acts.push(rm);
        }
        const row = addonRow(a, acts, grip);
        row.addEventListener("pointerdown", (e) => dragAddon(e, row, a.transportUrl, i));
        return row;
      }),
      h("div", { style: "margin-top:14px" },
        h("button", { class: "btn focusable", onclick: (e) => busy(e.currentTarget, async () => { app.addons = await call("addons", { refresh: true }); drawInstalled(); drawDiscover(); toast(tr("set.synced")); }) }, tr("addon.resync"))));
  };

  const dragAddon = (e, row, url, from) => {
    if (e.button > 0 || installedPanel.classList.contains("busy") || installedPanel.querySelector(".addon.dragging")) return;
    const onGrip = !!e.target.closest(".addon-grip");
    if (!onGrip && e.target.closest("button, a, input, select")) return;
    const touch = e.pointerType !== "mouse";
    const pid = e.pointerId;
    const x0 = e.clientX, y0 = e.clientY;
    let lastY = y0, started = false, hold = 0, frame = 0, target = from;
    let rows = [], tops = [], heights = [], scroller = null, scroll0 = 0;
    const block = (ev) => ev.preventDefault();
    const layout = () => {
      const dy = lastY - y0 + scroller.scrollTop - scroll0;
      const center = tops[from] + heights[from] / 2 + dy;
      target = from;
      rows.forEach((r, j) => {
        const c = tops[j] + heights[j] / 2;
        const up = j > from && c < center, down = j < from && c > center;
        if (up) target++;
        if (down) target--;
        if (j !== from) r.style.transform = up ? `translateY(${-heights[from]}px)` : down ? `translateY(${heights[from]}px)` : "";
      });
      row.style.transform = `translateY(${dy}px)`;
    };
    const tick = () => {
      const view = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
      const over = lastY < view.top + 80 ? lastY - view.top - 80 : lastY > view.bottom - 80 ? lastY - view.bottom + 80 : 0;
      if (over) scroller.scrollBy(0, Math.max(-22, Math.min(22, over / 3)));
      layout();
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      started = true;
      rows = [...installedPanel.querySelectorAll(".addon.sortable")];
      scroller = scrollParent(row);
      scroll0 = scroller.scrollTop;
      tops = rows.map((r) => r.getBoundingClientRect().top + scroll0);
      heights = rows.map((r) => r.getBoundingClientRect().height);
      try { row.setPointerCapture(pid); } catch {}
      row.classList.add("dragging");
      for (const r of rows) if (r !== row) r.style.transition = "transform .18s var(--ease)";
      document.body.classList.add("no-select");
      document.addEventListener("touchmove", block, { passive: false });
      tick();
    };
    const stop = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", end);
      row.removeEventListener("pointercancel", end);
      document.removeEventListener("touchmove", block);
      document.body.classList.remove("no-select");
    };
    const move = (ev) => {
      if (ev.pointerId !== pid) return;
      lastY = ev.clientY;
      if (started) return;
      const far = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      if (touch && !onGrip) { if (far > 8) stop(); return; }
      if (far > 4) begin();
    };
    const end = (ev) => {
      if (ev.pointerId !== pid) return;
      const was = started;
      started = false;
      stop();
      if (!was) return;
      const to = target;
      const slot = to > from ? tops[to] + heights[to] - tops[from] - heights[from] : to < from ? tops[to] - tops[from] : 0;
      row.style.transition = "transform .16s var(--ease)";
      row.style.transform = `translateY(${slot}px)`;
      setTimeout(() => {
        for (const r of rows) { r.style.transition = ""; r.style.transform = ""; }
        row.classList.remove("dragging");
        if (to === from) return;
        if (to > from) rows[to].after(row); else rows[to].before(row);
        installedPanel.classList.add("busy");
        call("addon_move", { url, delta: to - from })
          .then((list) => { app.addons = list; }, (err) => toast(err, true))
          .finally(() => { installedPanel.classList.remove("busy"); drawInstalled(); });
      }, 170);
    };
    row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", end);
    row.addEventListener("pointercancel", end);
    if (onGrip) { e.preventDefault(); begin(); }
    else if (touch) hold = setTimeout(() => { if (!started) begin(); }, 280);
    else e.preventDefault();
  };

  let filter = "", term = "";
  const pills = h("div", { class: "seasons" });
  const search = h("input", { class: "field", placeholder: tr("addon.search"), spellcheck: "false", style: "max-width:320px;margin:0" });
  search.addEventListener("input", () => { term = search.value.trim().toLowerCase(); drawDiscover(); });
  const drawPills = () => put(pills, ...TYPE_FILTERS.map(([k, label]) => h("button", { class: `pill focusable ${filter === k ? "on" : ""}`, onclick: () => { filter = k; drawPills(); drawDiscover(); } }, tr(label))));
  drawPills();
  const discoverPanel = h("div", { class: "panel wide-panel" }, h("h3", {}, tr("nav.discover")),
    h("div", { class: "discover-tools" }, pills, search), discoverList);

  const drawDiscover = () => {
    if (!app.discover) return;
    const have = new Set(app.addons.map((a) => a.transportUrl));
    const haveIds = new Set(app.addons.map((a) => a.manifest?.id));
    const known = new Set(TYPE_FILTERS.map(([k]) => k).filter((k) => k && k !== "other"));
    const items = app.discover.filter((a) => {
      const mf = a.manifest || {};
      const types = mf.types || [];
      if (filter === "other" ? types.some((t) => known.has(t)) : filter && !types.includes(filter)) return false;
      if (term && !`${mf.name} ${mf.description}`.toLowerCase().includes(term)) return false;
      return true;
    });
    put(discoverList, ...items.slice(0, 150).map((a) => {
      const mf = a.manifest || {};
      const acts = [];
      const installed = have.has(a.transportUrl) || haveIds.has(mf.id);
      const needsConfig = mf.behaviorHints?.configurationRequired;
      if (mf.behaviorHints?.configurable || needsConfig) acts.push(h("button", { class: "pill focusable", onclick: () => configure(a.transportUrl) }, tr("addon.configure")));
      if (installed) acts.push(h("span", { class: "tag on" }, tr("addon.isInstalled")));
      else if (!needsConfig) {
        const b = h("button", { class: "pill focusable on" }, tr("addon.add"));
        b.addEventListener("click", () => install(a.transportUrl, b));
        acts.push(b);
      }
      return addonRow(a, acts);
    }));
    if (!items.length) put(discoverList, h("div", { class: "empty" }, tr("addon.noMatch")));
  };

  view.append(h("div", { class: "page plain" }, h("h1", {}, tr("nav.addons")), installPanel, installedPanel, discoverPanel));
  drawInstalled();
  input.focus({ preventScroll: true });
  if (!app.discover) {
    try { app.discover = await call("addon_discover"); }
    catch (e) { put(discoverList, h("div", { class: "empty" }, tr("addon.listFail", { e }))); return; }
  }
  drawDiscover();
}

function render() {
  const { route, params } = app.stack[app.stack.length - 1];
  clearInterval(app.heroTimer);
  clearTimeout(app.previewTimer);
  if (!$("#sheet").hidden) closeSheet();
  const view = $("#view");
  put(view, );
  view.scrollTop = 0;
  $("#topbar").hidden = route === "login";
  $("#dock").hidden = route === "login";
  $(".chip-menu")?.remove();
  $$("#topbar [data-route], #dock [data-route]").forEach((b) => b.classList.toggle("active", b.dataset.route === route));
  $("#discover-chip").classList.toggle("active", route === "discover");
  ROUTES[route](view, params || {});
  if (!TOP_ROUTES.includes(route)) $$(".tab, .chip, .dock-btn").forEach((t) => t.classList.remove("active"));
  paintNav();
  const canBack = app.stack.length > 1;
  $("#back-btn").hidden = !canBack;
  $("#topbar").classList.toggle("can-back", canBack);
  navSync();
}

function go(route, params = {}, replace = false) {
  if (TOP_ROUTES.includes(route) || route === "login") app.stack = [];
  else if (replace) app.stack.pop();
  app.stack.push({ route, params });
  render();
}

const nav = { depth: 0, skip: false, queued: false };
const navLayers = () => Math.max(0, app.stack.length - 1) + ($("#sheet").hidden ? 0 : 1) + (pl.open ? 1 : 0);

function navSync() {
  if (TAURI || LG_TV || nav.queued) return;
  nav.queued = true;
  queueMicrotask(() => {
    nav.queued = false;
    if (nav.skip) return;
    const want = navLayers();
    while (nav.depth < want) history.pushState({ wistvDepth: ++nav.depth }, "");
    if (want < nav.depth) {
      const n = nav.depth - want;
      nav.depth = want;
      nav.skip = true;
      history.go(-n);
    }
  });
}

if (!TAURI && !LG_TV) {
  window.addEventListener("popstate", (e) => {
    const depth = e.state?.wistvDepth || 0;
    nav.depth = depth;
    if (nav.skip) { nav.skip = false; navSync(); return; }
    while (navLayers() > depth) if (!stepBack()) break;
    navSync();
  });
}

function stepBack() {
  const top = topLayer();
  if (top) { top._back?.(); return true; }
  if (pl.open) {
    if (pl.menu) { toggleMenu(null); if (TV_APP) plFocusStart(); return true; }
    if (TV_APP && plFocus()) { plFocus().blur(); pl.ui.root.classList.add("idle"); return true; }
    return closePlayer();
  }
  if (!$("#sheet").hidden) { closeSheet(); return true; }
  if (app.stack.length > 1) { app.stack.pop(); render(); return true; }
  const cur = app.stack[0]?.route;
  if (cur && cur !== "home" && cur !== "login") { go("home"); return true; }
  return false;
}

function back() {
  if (topLayer()) { stepBack(); return; }
  if (!TAURI && nav.depth > 0 && navLayers() > 0) { history.back(); return; }
  stepBack();
}

window.__wistvBack = () => stepBack();

if (CAST_REMOTE) document.addEventListener("visibilitychange", () => { if (document.hidden) castStop(); else castStart(); });

if (TAURI) document.addEventListener("visibilitychange", async () => {
  if (document.hidden || pl.open) return;
  const route = app.stack[app.stack.length - 1]?.route;
  if (await syncAddons(120000) && (route === "home" || route === "movie" || route === "series")) render();
});

const BG_KEEP_VIDEO_MS = 60000;
if (PHONE_APP) document.addEventListener("visibilitychange", async () => {
  if (document.hidden) {
    if (!pl.open) return;
    if (ANDROID && pl.miniOk && await call("player_mini_state").then((st) => !!st?.on, () => false)) return;
    if (!document.hidden || !pl.open || pl.bgVideo) return;
    pl.bgVideo = true;
    call("player_background", { hidden: true, drop: false }).catch(() => {});
    clearTimeout(pl.bgDrop);
    pl.bgDrop = setTimeout(() => { if (document.hidden && pl.bgVideo) call("player_background", { hidden: true, drop: true }).catch(() => {}); }, BG_KEEP_VIDEO_MS);
  }
  else {
    clearTimeout(pl.bgDrop);
    if (!ANDROID && pl.miniAuto && pl.open) call("player_mini", { on: false }).then(() => { if (pl.mini) applyMini(false); }).catch(() => {});
    if (pl.bgVideo) { pl.bgVideo = false; call("player_background", { hidden: false }).catch(() => {}); }
  }
});

if (TAURI) listen("update-state", (e) => { if (e.payload?.version) toast(tr("app.updating", { v: e.payload.version })); });

function visible(el) {
  if (el.disabled || el.offsetParent === null) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

let lastFocus = null;
if (TV_APP) document.addEventListener("focusout", (e) => {
  const r = e.target.getBoundingClientRect?.();
  if (r?.width) lastFocus = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});

function moveFocus(dir, pool) {
  const scope = topLayer() || (!$("#sheet").hidden ? $("#sheet") : document);
  const items = pool || $$(".focusable", scope).filter(visible);
  const cur = document.activeElement;
  if (!cur || !items.includes(cur)) {
    const off = (el) => { const b = el.getBoundingClientRect(); return Math.hypot(b.left + b.width / 2 - lastFocus.x, b.top + b.height / 2 - lastFocus.y); };
    (TV_APP && lastFocus ? items.reduce((a, b) => (!a || off(b) < off(a) ? b : a), null) : items[0])?.focus();
    return;
  }
  const a = cur.getBoundingClientRect();
  const acx = a.left + a.width / 2, acy = a.top + a.height / 2;
  const sameRow = cur.closest(".row");
  let best = null, bestScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const bcx = b.left + b.width / 2, bcy = b.top + b.height / 2;
    let primary, secondary;
    if (dir === "r") { if (bcx <= acx + 2) continue; primary = b.left - a.right; secondary = Math.abs(bcy - acy); }
    else if (dir === "l") { if (bcx >= acx - 2) continue; primary = a.left - b.right; secondary = Math.abs(bcy - acy); }
    else if (dir === "d") { if (bcy <= acy + 2) continue; primary = b.top - a.bottom; secondary = Math.abs(bcx - acx); }
    else { if (bcy >= acy - 2) continue; primary = a.top - b.bottom; secondary = Math.abs(bcx - acx); }
    let score = Math.max(primary, 0) + secondary * ((dir === "l" || dir === "r") ? 3 : 0.6);
    if ((dir === "l" || dir === "r") && sameRow && el.closest(".row") === sameRow) score -= 10000;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (!best) return;
  best.focus({ preventScroll: !pool });
  if (pool) return;
  const row = best.closest(".row");
  if (row) {
    const rr = row.getBoundingClientRect(), br = best.getBoundingClientRect();
    const pad = 60;
    if (br.left < rr.left + pad) row.scrollBy({ left: br.left - rr.left - pad });
    else if (br.right > rr.right - pad) row.scrollBy({ left: br.right - rr.right + pad });
  }
  if (dir === "u" || dir === "d") {
    const view = $("#view");
    const target = best.closest(".shelf") || best;
    if (best.closest(".hero, .detail-top")) view.scrollTo({ top: 0 });
    else if (!best.closest("#sheet, #topbar")) target.scrollIntoView({ block: "center" });
  } else if (!row) best.scrollIntoView({ block: "nearest", inline: "nearest" });
}

document.addEventListener("keydown", (e) => {
  if (pl.open && !topLayer()) { playerKey(e); return; }
  const inInput = e.target instanceof HTMLInputElement;
  const dirs = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d" };
  if (dirs[e.key]) {
    if (inInput && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    e.preventDefault();
    if (inInput) e.target.blur();
    moveFocus(dirs[e.key]);
  } else if (e.key === "Escape" || (e.key === "Backspace" && !inInput)) {
    e.preventDefault();
    if (inInput && e.key === "Escape") e.target.blur();
    back();
  } else if (e.key === "/" && !inInput && !pl.open && !topLayer()) {
    e.preventDefault();
    go("search");
  }
});

$("#scrim").addEventListener("click", () => back());
$("#back-btn").addEventListener("click", () => back());
$("#avatar").addEventListener("click", (e) => {
  if (!app.user || !hasProfiles()) return;
  e.stopImmediatePropagation();
  openProfiles();
}, true);
$$("#topbar [data-route], #dock [data-route]").forEach((b) => b.addEventListener("click", () => go(b.dataset.route)));
$("#discover-chip").addEventListener("click", (e) => discoverMenu(e.currentTarget));
$("#view").addEventListener("scroll", () => $("#topbar").classList.toggle("solid", $("#view").scrollTop > 40), { passive: true });
document.addEventListener("mouseup", (e) => { if (e.button === 3) back(); });

(() => {
  let d = null;
  let suppressUntil = 0;
  const glide = (row, v) => {
    v = Math.max(-3, Math.min(3, v));
    const step = () => {
      if (Math.abs(v) < 0.03 || !row.isConnected) { row.classList.remove("dragging"); return; }
      row.scrollLeft += v * 16;
      v *= 0.93;
      row._glide = requestAnimationFrame(step);
    };
    step();
  };
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const row = e.target.closest(".row");
    if (!row || row.scrollWidth <= row.clientWidth + 2) return;
    cancelAnimationFrame(row._glide);
    row.classList.remove("dragging");
    d = { row, id: e.pointerId, x: e.clientX, left: row.scrollLeft, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false };
  });
  document.addEventListener("pointermove", (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      d.row.classList.add("dragging");
      try { d.row.setPointerCapture(e.pointerId); } catch (err) {}
    }
    const t = performance.now();
    const dt = t - d.lastT;
    if (dt >= 8) {
      d.v = 0.7 * ((d.lastX - e.clientX) / dt) + 0.3 * d.v;
      d.lastX = e.clientX;
      d.lastT = t;
    }
    d.row.scrollLeft = d.left - dx;
    e.preventDefault();
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const { row, moved } = d;
    const v = performance.now() - d.lastT > 80 ? 0 : d.v;
    d = null;
    if (!moved) return;
    suppressUntil = performance.now() + 120;
    glide(row, v);
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  document.addEventListener("click", (e) => {
    if (performance.now() < suppressUntil) { e.preventDefault(); e.stopPropagation(); suppressUntil = 0; }
  }, true);
  document.addEventListener("dragstart", (e) => { if (e.target.closest?.(".row")) e.preventDefault(); });
})();

{
  listen("player-state", ({ payload }) => onPlayerState(payload));
  listen("player-fullscreen", ({ payload }) => {
    pl.fs = !!payload?.on;
    if (pl.ui) pl.ui.fs.innerHTML = pl.fs ? ICON.unfull : ICON.full;
    if (pl.open) wake();
  });
  listen("player-mini", ({ payload }) => applyMini(!!payload?.on));
  listen("player-ended", ({ payload }) => {
    if (!pl.open || payload.session !== pl.session) return;
    if (payload.error) toast(tr("pl.error", { e: errText(payload.error) }), true);
    if (payload.ended && roomGuest()) { roomEndWait(); return; }
    if (payload.ended && nextEpisode()) { playNext(true); return; }
    closePlayer(false);
  });
  listen("library-changed", async ({ payload }) => {
    if (payload && payload.error) toast(tr("pl.progressFail", { e: errText(payload.error) }), true);
    if (payload && payload.quiet) return;
    await refreshLibrary();
    refreshBell();
    const cur = app.stack[app.stack.length - 1];
    if (cur && !pl.open && $("#sheet").hidden && (cur.route === "home" || cur.route === "detail" || cur.route === "library")) {
      const scroll = $("#view").scrollTop;
      render();
      if (cur.route === "detail") requestAnimationFrame(() => { $("#view").scrollTop = scroll; });
    }
  });
}

async function startupOpen() {
  let url = null;
  try { url = await call("startup_open"); } catch (e) { url = null; }
  if (!url) return;
  startPlayback({ id: "local:open", type: "movie", name: tr("pl.test") }, "local:open", "", { url }, 0);
}

const homeSig = () => JSON.stringify([
  app.addons.map((a) => a.transportUrl),
  continueItems().slice(0, 20).map((i) => [i._id, i.state?.video_id, Math.round((i.state?.timeOffset || 0) / 60000)]),
]);

async function boot() {
  castStart();
  const hit = cacheGet(bootKey());
  const fresh = Promise.allSettled([call("addons"), call("library")]);
  const apply = ([addons, library]) => {
    if (addons.status === "fulfilled") { app.addons = addons.value; addonsAt = Date.now(); }
    else { app.addons = app.addons || []; toast(tr("addon.loadFail", { e: addons.reason }), true); }
    if (library.status === "fulfilled") app.library = library.value;
    else app.library = app.library || [];
    if (addons.status === "fulfilled") saveBoot();
  };
  paintAvatar();
  if (hit && Array.isArray(hit.v?.addons) && hit.v.addons.length) {
    app.addons = hit.v.addons;
    app.library = Array.isArray(hit.v.library) ? hit.v.library : [];
    go("home");
    const before = homeSig();
    apply(await fresh);
    const cur = app.stack[app.stack.length - 1];
    if (homeSig() !== before && cur?.route === "home" && !pl.open && $("#sheet").hidden && $("#view").scrollTop < 40) render();
    refreshBell();
    startAutoUpdate();
    return;
  }
  app.addons = [];
  app.library = [];
  apply(await fresh);
  go("home");
  refreshBell();
  startAutoUpdate();
}

const BELL_REFRESH_MS = 30 * 60 * 1000;
const bell = { list: [], at: 0, run: null };
const phoneLayout = () => matchMedia("(max-width: 760px), (hover: none) and (pointer: coarse) and (max-height: 520px)").matches;
const bellMap = (k) => { const v = pref(k, {}); return v && typeof v === "object" ? v : {}; };

function bellMark(key, ids) {
  const now = new Map(bell.list.map((b) => [b.id, b.latest]));
  const map = { ...bellMap(key) };
  for (const id of ids) map[id] = now.get(id) || new Date().toISOString();
  const keep = Object.entries(map).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 300);
  setPref(key, Object.fromEntries(keep));
}

function sinceText(iso) {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
  if (days >= 30) return formatDate(new Date(iso), { day: "numeric", month: "short" });
  return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(-days, "day");
}

function paintBell(ring = false) {
  const btn = $("#bell-btn");
  if (!btn) return;
  const n = bell.list.length;
  const badge = $(".bell-badge", btn);
  badge.hidden = !n;
  badge.textContent = n > 9 ? "9+" : String(n);
  btn.setAttribute("aria-label", n ? tr("bell.titleCount", { n }) : tr("bell.title"));
  if (ring && n) { btn.classList.remove("ring"); void btn.offsetWidth; btn.classList.add("ring"); }
}

function refreshBell() {
  if (bell.run) return bell.run;
  bell.run = (async () => {
    const before = new Set(bell.list.map((b) => `${b.id}@${b.latest}`));
    let fresh = new Map();
    try { fresh = app.library.length ? await freshEpisodes() : new Map(); } catch (e) { fresh = new Map(); }
    const seen = bellMap("bellSeen");
    bell.list = [...fresh.entries()]
      .filter(([id, add]) => !(seen[id] && String(seen[id]) >= add.latest))
      .map(([id, add]) => {
        const li = libEntry(id);
        return { id, name: plainName(li?.name || ""), poster: li?.poster || "", count: add.count, first: add.first, latest: add.latest };
      })
      .sort((a, b) => b.latest.localeCompare(a.latest));
    bell.at = Date.now();
    paintBell(bell.list.some((b) => !before.has(`${b.id}@${b.latest}`)));
    if ($(".bell-layer")) drawBellList();
    bellToast();
  })().finally(() => { bell.run = null; });
  return bell.run;
}

function clearBell() {
  bell.list = [];
  bell.at = 0;
  paintBell();
  $(".bell-toast")?.remove();
}

function openBellItem(b) {
  bellMark("bellSeen", [b.id]);
  bell.list = bell.list.filter((x) => x.id !== b.id);
  paintBell();
  $(".bell-layer")?.remove();
  go("detail", { kind: "series", id: b.id, video: b.first.id });
}

function bellSeenOne(b, row) {
  bellMark("bellSeen", [b.id]);
  bell.list = bell.list.filter((x) => x.id !== b.id);
  paintBell();
  const next = row.nextElementSibling || row.previousElementSibling;
  row.classList.add("leaving");
  setTimeout(() => {
    row.remove();
    if (!bell.list.length) drawBellList();
    else next?.focus({ preventScroll: true });
  }, 220);
}

function bellRow(b) {
  const poster = b.poster
    ? h("img", { class: "bell-poster", src: b.poster, alt: "", loading: "lazy", onerror: (e) => e.target.replaceWith(h("span", { class: "bell-poster" }, firstLetter(b.name))) })
    : h("span", { class: "bell-poster" }, firstLetter(b.name));
  const ep = epLabelFromId(b.first.id);
  const row = h("div", { class: "bell-item focusable", role: "button", tabindex: "0", "data-id": b.id },
    poster,
    h("div", { class: "bell-text" },
      h("b", {}, b.name || tr("common.unknown")),
      h("span", { class: "bell-new" }, tr("bell.count", { n: b.count })),
      h("small", {}, [ep, sinceText(b.latest)].filter(Boolean).join(" · "))),
    h("button", { class: "bell-seen focusable", title: tr("bell.seen"), "aria-label": tr("bell.seenOf", { name: b.name }), html: `${ICON.check}<span>${tr("bell.seenShort")}</span>`, onclick: (e) => { e.stopPropagation(); bellSeenOne(b, row); } }));
  row.addEventListener("click", () => openBellItem(b));
  row.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === row) { e.preventDefault(); openBellItem(b); } });
  return row;
}

function drawBellList() {
  const box = $(".bell-layer");
  if (!box) return;
  const panel = $(".bell-panel", box);
  const all = h("button", { class: "bell-all focusable", onclick: () => {
    bellMark("bellSeen", bell.list.map((b) => b.id));
    bell.list = [];
    paintBell();
    drawBellList();
  } }, tr("bell.allSeen"));
  const head = h("div", { class: "bell-head" }, h("h2", {}, tr("bell.head")), bell.list.length > 1 ? all : null);
  const body = bell.list.length
    ? h("div", { class: "bell-list" }, ...bell.list.map(bellRow))
    : h("div", { class: "bell-empty", html: ICON.bell }, h("b", {}, tr("bell.empty")), h("span", {}, tr("bell.emptyHint")));
  put(panel, head, body);
}

function openBell() {
  if ($(".bell-layer")) return;
  $(".bell-toast")?.remove();
  const btn = $("#bell-btn");
  const close = () => { box.remove(); btn?.focus({ preventScroll: true }); };
  const box = layer("bell-layer", close);
  const r = btn.getBoundingClientRect();
  const panel = h("div", { class: "bell-panel", role: "dialog", "aria-label": tr("bell.head") });
  panel.style.setProperty("--bell-top", `${Math.round(r.bottom + 10)}px`);
  panel.style.setProperty("--bell-right", `${Math.max(12, Math.round(innerWidth - r.right - 8))}px`);
  box.append(panel);
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  drawBellList();
  ($(".bell-item", panel) || $(".bell-all", panel))?.focus({ preventScroll: true });
  if (Date.now() - bell.at > 60000) refreshBell();
}

function bellToast() {
  if (!phoneLayout() || document.hidden || pl.open || topLayer() || !bell.list.length) return;
  const told = bellMap("bellBanner");
  const fresh = bell.list.filter((b) => !(told[b.id] && String(told[b.id]) >= b.latest));
  if (!fresh.length) return;
  bellMark("bellBanner", fresh.map((b) => b.id));
  $(".bell-toast")?.remove();
  const b = fresh[0];
  const ep = epLabelFromId(b.first.id);
  const line = fresh.length > 1 ? tr("bell.many", { name: b.name, n: fresh.length - 1 }) : ep ? `${b.name} · ${ep}` : b.name;
  let timer;
  const hide = () => {
    clearTimeout(timer);
    if (!el.isConnected) return;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 260);
  };
  const el = h("div", { class: "bell-toast", role: "status" },
    h("span", { class: "bell-toast-icon", html: ICON.bell }, h("i", {}, String(Math.min(bell.list.length, 99)))),
    h("button", { class: "bell-toast-text focusable", onclick: () => { hide(); if (fresh.length > 1) openBell(); else openBellItem(b); } },
      h("b", {}, tr(fresh.length > 1 ? "bell.head" : "bell.newEp")),
      h("span", {}, line)),
    h("button", { class: "bell-toast-x focusable", "aria-label": tr("common.close"), html: ICON.close, onclick: hide }));
  let startY = null;
  el.addEventListener("touchstart", (e) => { startY = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchmove", (e) => { if (startY != null && e.touches[0].clientY - startY < -24) { startY = null; hide(); } }, { passive: true });
  document.body.append(el);
  timer = setTimeout(hide, 8000);
}

$("#bell-btn")?.addEventListener("click", openBell);
setInterval(() => { if (app.user && !document.hidden) refreshBell(); }, BELL_REFRESH_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden && app.user && Date.now() - bell.at > BELL_REFRESH_MS / 2) refreshBell(); });

const YT_ID = /^[\w-]{11}$/;
const ytFromUrl = (u) => {
  const m = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(String(u || ""));
  return m ? m[1] : "";
};

function metaTrailers(m) {
  const out = [];
  for (const t of Array.isArray(m?.trailerStreams) ? m.trailerStreams : []) if (YT_ID.test(t?.ytId || "")) out.push({ id: t.ytId, title: t.title || "" });
  for (const t of Array.isArray(m?.trailers) ? m.trailers : []) {
    if (YT_ID.test(t?.source || "") && (!t.type || /trailer|teaser|clip/i.test(t.type))) out.push({ id: t.source, title: /^trailer$/i.test(t.type || "") ? "" : t.type || "" });
  }
  return out;
}

function streamTrailers(groups) {
  const out = [];
  for (const g of groups) for (const s of g.streams || []) {
    if (s.url || s.infoHash) continue;
    const id = YT_ID.test(s.ytId || "") ? s.ytId : ytFromUrl(s.externalUrl);
    if (id) out.push({ id, title: String(s.title || s.name || "").split("\n")[0].trim() });
  }
  return out;
}

const mergeTrailers = (...lists) => {
  const seen = new Set();
  return lists.flat().filter((t) => !seen.has(t.id) && seen.add(t.id));
};

function openTrailer(list, name, start = 0) {
  if (!list.length) return;
  $(".trailer-layer")?.remove();
  const back = document.activeElement;
  let cur = Math.min(start, list.length - 1);
  const frameBox = h("div", { class: "trailer-frame" });
  const chips = h("div", { class: "trailer-chips" });
  const youtube = h("button", { class: "btn focusable", html: `${ICON.external}<span>${tr("trailer.youtube")}</span>`, onclick: () => call("open_url", { url: `https://www.youtube.com/watch?v=${list[cur].id}` }).catch((e) => toast(e, true)) });
  const onMsg = (e) => {
    const frame = $("iframe", frameBox);
    if (!frame || e.source !== frame.contentWindow) return;
    let d;
    try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (d && d.event === "onError") blocked();
  };
  const close = () => { window.removeEventListener("message", onMsg); box.remove(); back?.focus?.({ preventScroll: true }); };
  const blocked = () => {
    if ($(".trailer-blocked", frameBox)) return;
    frameBox.append(h("div", { class: "trailer-blocked" },
      h("p", {}, tr("trailer.blocked")),
      h("button", { class: "btn primary focusable", html: `${ICON.external}<span>${tr("trailer.youtube")}</span>`, onclick: () => youtube.click() })));
  };
  const show = () => {
    const frame = h("iframe", {
      src: `https://www.youtube-nocookie.com/embed/${list[cur].id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`,
      title: tr("trailer.title", { name }),
      allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
      allowfullscreen: true,
      referrerpolicy: "strict-origin-when-cross-origin",
    });
    frame.addEventListener("load", () => {
      try { frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch (x) {}
    });
    put(frameBox, frame);
    put(chips, ...(list.length > 1 ? list.map((t, i) => h("button", { class: `pill focusable ${i === cur ? "on" : ""}`, onclick: () => { cur = i; show(); } }, t.title || tr("det.trailerN", { n: i + 1 }))) : []));
  };
  const box = layer("trailer-layer", close);
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  put(box, h("div", { class: "trailer-box", role: "dialog", "aria-label": tr("trailer.title", { name }) },
    h("div", { class: "trailer-head" },
      h("h2", {}, tr("trailer.title", { name })),
      h("button", { class: "icon-btn focusable trailer-x", "aria-label": tr("common.close"), html: ICON.close, onclick: close })),
    frameBox,
    h("div", { class: "trailer-foot" }, chips, youtube)));
  window.addEventListener("message", onMsg);
  show();
  $(".trailer-x", box).focus({ preventScroll: true });
}

const DOWNLOAD_PAGE = "https://film.wis237.online/";
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;
const upd = { ready: 0, busy: false, timer: 0 };

const stampText = (v) => (v > 0 ? new Intl.DateTimeFormat(locale(), { dateStyle: "short", timeStyle: "short" }).format(new Date(v * 1000)) : "");

async function applyUiUpdate() {
  const r = await call("ui_update", { apply: true });
  if (r?.state === "applied") {
    await flushPrefs().catch(() => {});
    setTimeout(() => location.reload(), 600);
  }
  return r;
}

function updatePanel() {
  const panel = h("div", { class: "panel upd-panel" });
  const info = h("p", { class: "hint" });
  const status = h("p", { class: "upd-status", role: "status" });
  const btn = h("button", { class: "btn focusable", html: `${ICON.refresh}<span>${tr("upd.check")}</span>` });
  const getApp = h("button", { class: "btn primary focusable", hidden: true, html: `${ICON.external}<span>${tr("upd.getApp")}</span>`, onclick: () => call("open_url", { url: DOWNLOAD_PAGE }).catch((e) => toast(e, true)) });
  const say = (text, bad = false) => { status.textContent = text; status.classList.toggle("bad", bad); };
  const showInfo = async () => {
    const appV = TAURI?.app?.getVersion ? await TAURI.app.getVersion().catch(() => "") : "";
    const ui = TAURI ? await call("ui_version").catch(() => null) : null;
    const bits = [appV ? tr("upd.appV", { v: appV }) : "", ui?.v ? tr("upd.uiV", { t: stampText(ui.v) }) : "", ui?.hot ? tr("upd.hot") : ""].filter(Boolean);
    info.textContent = bits.join(" · ");
  };
  btn.addEventListener("click", async () => {
    if (upd.busy) return;
    upd.busy = true;
    btn.disabled = true;
    getApp.hidden = true;
    say(tr("upd.checking"));
    try {
      if (!TAURI) { say(tr("upd.applied")); setTimeout(() => location.reload(), 600); return; }
      const r = await applyUiUpdate();
      if (r?.state === "applied") { say(tr("upd.applied")); return; }
      if (!PHONE_APP) {
        say(tr("upd.checkingApp"));
        const a = await call("app_update").catch(() => null);
        if (a?.version) { say(tr("app.updating", { v: a.version })); return; }
      }
      if (r?.state === "native") { say(PHONE_APP ? tr("upd.needApp") : tr("upd.latest")); getApp.hidden = !PHONE_APP; }
      else if (r?.state === "off") say(tr("upd.off"));
      else say(tr("upd.latest"));
    } catch (e) {
      say(tr("upd.failed", { e: errText(e) }), true);
    } finally {
      upd.busy = false;
      btn.disabled = false;
    }
  });
  put(panel, h("h3", {}, tr("upd.title")), h("p", { class: "hint" }, tr("upd.hint")), info, h("div", { class: "upd-actions" }, btn, getApp), status);
  showInfo();
  return panel;
}

function offerUpdate() {
  if (!upd.ready || pl.open || $(".upd-bar")) return;
  const bar = h("div", { class: "upd-bar", role: "status" },
    h("span", {}, tr("upd.ready")),
    h("button", { class: "btn primary focusable", onclick: async () => {
      bar.remove();
      try { const r = await applyUiUpdate(); if (r?.state !== "applied") toast(tr("upd.latest")); } catch (e) { toast(e, true); }
    } }, tr("upd.now")),
    h("button", { class: "icon-btn focusable", "aria-label": tr("common.close"), html: ICON.close, onclick: () => { bar.remove(); upd.ready = 0; } }));
  document.body.append(bar);
}

async function autoUpdate() {
  if (!TAURI || upd.busy || document.hidden) return;
  try {
    const r = await call("ui_update", { apply: false });
    if (r?.state === "staged") { upd.ready = r.v; offerUpdate(); }
  } catch (e) {}
}

function startAutoUpdate() {
  if (!TAURI || upd.timer) return;
  upd.timer = setInterval(autoUpdate, UPDATE_EVERY_MS);
  setTimeout(autoUpdate, 20000);
}

const INTRO_LINE = "YOUR WISH, WE FULL-FILLED";

function playIntro() {
  const box = h("div", { id: "intro", "aria-hidden": "true" });
  document.body.append(box);
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.append(n); return n; };
  const W = 640, H = 260, BASE = 150, SIZE = 112, SY = BASE + 24;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: "100%", preserveAspectRatio: "xMidYMid meet" }, box);
  const font = getComputedStyle(document.body).fontFamily.replace(/"/g, "'");
  const defs = el("defs", {}, svg);
  const filter = el("filter", { id: "intro-bend", x: "-20%", y: "-60%", width: "140%", height: "220%" }, defs);
  const noise = el("feTurbulence", { type: "fractalNoise", baseFrequency: "0.012 0.05", numOctaves: "2", seed: "4", result: "n" }, filter);
  const warp = el("feDisplacementMap", { in: "SourceGraphic", in2: "n", scale: "0", xChannelSelector: "R", yChannelSelector: "G" }, filter);
  const lineFilter = el("filter", { id: "intro-bend-line", x: "-10%", y: "-150%", width: "120%", height: "400%" }, defs);
  const lineNoise = el("feTurbulence", { type: "fractalNoise", baseFrequency: "0.02 0.08", numOctaves: "2", seed: "9", result: "n" }, lineFilter);
  const lineWarp = el("feDisplacementMap", { in: "SourceGraphic", in2: "n", scale: "0", xChannelSelector: "R", yChannelSelector: "G" }, lineFilter);
  const grad = el("linearGradient", { id: "intro-fill", gradientUnits: "userSpaceOnUse" }, defs);
  const stops = ["#ffffff", "#d2d2dc", "#ffffff", "#d2d2dc", "#b9b9c6"].map((c, i) => el("stop", { offset: i === 4 ? 1 : 0, "stop-color": c }, grad));
  const probe = el("text", { x: 0, y: BASE, "font-size": SIZE, "font-weight": 800, style: `font-family:${font}` }, svg);
  probe.textContent = "WiS";
  const xs = [0, 1, 2].map((i) => probe.getStartPositionOfChar(i).x);
  const wWiS = probe.getComputedTextLength();
  probe.textContent = "TV";
  probe.setAttribute("font-weight", 400);
  const wTV = probe.getComputedTextLength();
  probe.remove();
  const gap = SIZE * 0.24;
  const total = wWiS + gap + wTV;
  const x0 = (W - total) / 2;
  for (const [k, v] of [["x1", x0], ["y1", BASE - SIZE * 0.75], ["x2", x0 + wWiS], ["y2", BASE]]) grad.setAttribute(k, v);
  const scene = el("g", {}, svg);
  const string = el("path", { fill: "none", stroke: "#ffffff", "stroke-width": 2.4, "stroke-linecap": "round" }, scene);
  const word = el("g", { filter: "url(#intro-bend)" }, scene);
  const letters = [..."WiS"].map((ch, i) => {
    const t = el("text", { x: x0 + xs[i], y: BASE, "font-size": SIZE, "font-weight": 800, fill: "url(#intro-fill)", opacity: 0, style: `font-family:${font}` }, word);
    t.textContent = ch;
    return { t, cx: x0 + (xs[i] + (i < 2 ? xs[i + 1] : wWiS)) / 2 };
  });
  const tv = el("text", { x: x0 + wWiS + gap, y: BASE, "font-size": SIZE, "font-weight": 400, fill: "#ffffff", "fill-opacity": 0.6, opacity: 0, style: `font-family:${font}` }, scene);
  tv.textContent = "TV";
  const line = el("text", { x: W / 2, y: BASE + 66, "font-size": 19, "font-weight": 500, "letter-spacing": 6, "text-anchor": "middle", fill: "#ffffff", "fill-opacity": 0.78, opacity: 0, filter: "url(#intro-bend-line)", style: `font-family:${font}` }, scene);
  line.textContent = INTRO_LINE;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const spring = (p) => (p >= 1 ? 1 : 1 - Math.exp(-5 * p) * Math.cos(9 * p));
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t0 = performance.now();
  let exitAt = still ? 900 : 2900;
  let exitLen = 550;
  const clock = () => (still ? 1400 : 0) + performance.now() - t0;
  const skip = () => { const t = clock() - (still ? 1400 : 0); if (t < exitAt) { exitAt = t; exitLen = 280; } };
  box.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", skip, true);
  const frame = () => {
    const t = clock();
    const half = (total / 2 + 34) * easeOut(clamp(t / 500)) * (1 - 0.55 * easeOut(clamp((t - 1300) / 500)));
    const amp = 20 * Math.sin(Math.PI * clamp((t - 100) / 1300)) * Math.exp(-Math.max(0, t - 500) / 450);
    let d = "";
    for (let x = W / 2 - half; x <= W / 2 + half + 0.1; x += 5) {
      const u = (x - (W / 2 - half)) / Math.max(1, 2 * half);
      d += `${d ? "L" : "M"}${x.toFixed(1)} ${(SY + amp * Math.sin(u * Math.PI) * Math.sin(u * 5 * Math.PI - t * 0.014)).toFixed(1)}`;
    }
    string.setAttribute("d", d || `M${W / 2} ${SY}`);
    string.setAttribute("opacity", ((1 - clamp((t - 1500) / 450)) * 0.92).toFixed(3));
    letters.forEach((L, i) => {
      const p = clamp((t - 300 - i * 110) / 750);
      const sk = (1 - spring(p)) * -32 + 7 * Math.sin(Math.PI * clamp((t - 1150 - i * 85) / 380));
      L.t.setAttribute("opacity", clamp(p * 4).toFixed(3));
      L.t.setAttribute("transform", `translate(${L.cx} ${SY}) skewX(${sk.toFixed(2)}) scale(1 ${Math.max(0.02, spring(p)).toFixed(3)}) translate(${-L.cx} ${-SY})`);
    });
    const pt = easeOut(clamp((t - 760) / 600));
    tv.setAttribute("opacity", pt.toFixed(3));
    tv.setAttribute("transform", `translate(${((1 - pt) * 26).toFixed(1)} 0)`);
    const pl = easeOut(clamp((t - 1150) / 700));
    line.setAttribute("opacity", pl.toFixed(3));
    line.setAttribute("letter-spacing", (6 + 10 * (1 - pl)).toFixed(2));
    lineWarp.setAttribute("scale", (22 * (1 - easeOut(clamp((t - 1150) / 1000))) * clamp((t - 1100) / 150)).toFixed(2));
    lineNoise.setAttribute("baseFrequency", `0.02 ${(0.08 + 0.04 * Math.sin(t / 60)).toFixed(4)}`);
    warp.setAttribute("scale", (34 * (1 - easeOut(clamp((t - 250) / 1100))) * clamp(t / 250)).toFixed(2));
    noise.setAttribute("baseFrequency", `0.012 ${(0.05 + 0.025 * Math.sin(t / 70)).toFixed(4)}`);
    const sh = -0.3 + 1.6 * clamp((t - 1350) / 650);
    [sh - 0.16, sh, sh + 0.16].forEach((o, i) => stops[i + 1].setAttribute("offset", clamp(o).toFixed(3)));
    const pe = clamp((t - (still ? 1400 : 0) - exitAt) / exitLen);
    scene.setAttribute("transform", `translate(${W / 2} ${H / 2}) scale(${(1 + 0.07 * easeOut(pe)).toFixed(4)}) translate(${-W / 2} ${-H / 2})`);
    box.style.opacity = (1 - easeOut(pe)).toFixed(3);
    if (pe < 1) { requestAnimationFrame(frame); return; }
    window.removeEventListener("keydown", skip, true);
    box.remove();
  };
  requestAnimationFrame(frame);
}

(async () => {
  if (TAURI || STANDALONE || LG_TV) playIntro();
  try { app.user = await call("session"); } catch (e) { app.user = null; }
  let linked = null;
  let pairing = null;
  if (TAURI) {
    listen("deep-link", ({ payload }) => openRoomLinks(payload));
    let links = [];
    try { links = await call("startup_links"); } catch (e) { links = []; }
    linked = roomFromLinks(links);
    pairing = linkFromLinks(links);
    roomLinkFresh(linked);
    if (pairing) roomLinkFresh(`link:${pairing}`);
  }
  const invite = roomFromUrl() ?? linked;
  if (app.user) await startSignedIn();
  else if (invite != null || roomSaved()) { app.guest = true; loadPrefs(); await boot(); }
  else go("login");
  startupOpen();
  if (app.user || app.guest) roomResume(invite);
  if (pairing) linkApprove(pairing);
})().finally(() => startupDone());
