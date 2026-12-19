import { build } from "esbuild";
import postcss from "postcss";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ui = join(here, "..", "ui");
const dist = join(here, "dist");
const TARGET = "chrome68";
const SCREEN = { vw: 12.8, vh: 7.2, dvh: 7.2, svh: 7.2, lvh: 7.2, px: 1 };

function split(text) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && !depth) { out.push(text.slice(from, i)); from = i + 1; }
  }
  return [...out, text.slice(from)].map((s) => s.trim());
}

function pixels(expr) {
  const flat = expr.replace(/env\([^()]*\)/g, "0px").replace(/\bcalc\(/g, "(");
  if (/%|var\(|[a-z]+\(/i.test(flat)) return null;
  const sum = flat.replace(/(\d*\.?\d+)(px|vw|dvh|svh|lvh|vh)\b/g, (_, n, u) => String(Number(n) * SCREEN[u]));
  if (!/^[\d\s.+\-*/()]+$/.test(sum)) return null;
  return Math.round(Function(`return (${sum})`)() * 100) / 100;
}

function fold(value) {
  let out = value;
  for (;;) {
    const m = [...out.matchAll(/(^|[^\w-])(min|max|clamp)\(/g)].pop();
    if (!m) return { value: out };
    const open = m.index + m[0].length;
    let depth = 1, end = open;
    while (depth) { const c = out[end++]; if (c === "(") depth++; else if (c === ")") depth--; }
    const args = split(out.slice(open, end - 1));
    const known = args.map(pixels);
    const start = m.index + m[1].length;
    let text;
    if (known.every((x) => x != null)) {
      text = `${m[2] === "min" ? Math.min(...known) : m[2] === "max" ? Math.max(...known) : Math.min(Math.max(known[0], known[1]), known[2])}px`;
    } else {
      const px = known.find((x) => x != null);
      const other = args[known.findIndex((x) => x == null)];
      if (m[2] === "min" && px != null && start === 0 && end === out.length) return { value: `${px}px`, cap: other };
      text = m[2] === "max" ? other : px != null ? `${px}px` : args[0];
    }
    out = out.slice(0, start) + text + out.slice(end);
  }
}

const ratios = [];

function forTv(root) {
  const flex = new Set();
  root.walkRules((r) => r.walkDecls("display", (d) => { if (/flex/.test(d.value)) r.selectors.forEach((s) => flex.add(s)); }));
  root.walkDecls((d) => {
    if (/backdrop-filter/.test(d.prop)) { d.remove(); return; }
    if (d.prop === "margin-inline") { d.cloneBefore({ prop: "margin-left" }); d.prop = "margin-right"; }
    const { value, cap } = fold(d.value);
    d.value = value.replace(/(\d)(?:dvh|svh|lvh)\b/g, "$1vh");
    if (cap && d.prop === "width" && !d.parent.some((x) => x.prop === "max-width")) d.cloneAfter({ prop: "max-width", value: cap.replace(/(\d)dvh\b/g, "$1vh") });
    if (d.prop === "inset") {
      const v = d.value.split(/\s+(?![^(]*\))/);
      const [top, right = top, bottom = top, left = right] = v;
      for (const [prop, x] of Object.entries({ top, right, bottom, left })) d.cloneBefore({ prop, value: x });
      d.remove();
      return;
    }
    if (d.prop === "aspect-ratio") {
      const [w, h = 1] = d.value.split("/").map(Number);
      if (w && h) d.parent.selectors.forEach((s) => ratios.push([s, Math.round((w / h) * 1e4) / 1e4]));
    }
  });
  root.walkRules((r) => {
    if (r.parent.type === "atrule" && /keyframes/.test(r.parent.name)) return;
    r.selectors = [...new Set(r.selectors.flatMap((s) => {
      const t = s.replace(/:focus-visible/g, ":focus");
      const m = /^(.*):is\(([^()]*)\)(.*)$/.exec(t);
      return m ? split(m[2]).map((x) => `${m[1]}${x}${m[3]}`.replace(/(\S)(\[)/g, "$1$2")) : [t];
    }))].filter((s) => !/:has\(/.test(s));
    if (!r.selectors.length || !r.selector) { r.remove(); return; }
    const own = (p) => { let v; r.each((d) => { if (d.prop === p) v = d.value; }); return v; };
    const gap = own("gap");
    if (!gap || /grid/.test(own("display") || "")) return;
    const dir = own("flex-direction");
    if (!/flex/.test(own("display") || "") && !dir && !r.selectors.every((s) => flex.has(s))) return;
    const [gy, gx = gy] = gap.split(/\s+(?![^(]*\))/);
    const wrap = /^wrap/.test(own("flex-wrap") || own("flex-flow") || "");
    const column = /column/.test(dir || own("flex-flow") || "");
    const to = (tail) => r.selectors.map((s) => `html.nogap ${s.replace(/^(html|:root)(?=[\s.])\S*\s*/, "")} > ${tail}`).join(", ");
    const extra = wrap
      ? `${to("*")} { margin-right: ${gx}; margin-bottom: ${gy}; }`
      : `${to("* + *")} { ${column ? `margin-top: ${gy}; margin-left: 0` : `margin-left: ${gx}; margin-top: 0`}; }`;
    r.after(postcss.parse(extra).nodes);
  });
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const css = postcss.parse(readFileSync(join(ui, "styles.css"), "utf8"));
forTv(css);
const tvCss = join(dist, "tv.css");
writeFileSync(tvCss, `${css}\n${readFileSync(join(here, "lg.css"), "utf8")}`);

const common = { bundle: true, target: TARGET, minify: true, legalComments: "none", logLevel: "warning" };
await Promise.all([
  build({ ...common, entryPoints: [tvCss], outfile: join(dist, "styles.css"), external: ["*.png"] }),
  build({ ...common, entryPoints: [join(here, "shim.js")], outfile: join(dist, "shim.js"), format: "iife", banner: { js: `window.__wistvRatios=${JSON.stringify(ratios)};` } }),
  build({ ...common, entryPoints: [join(ui, "app.js")], outfile: join(dist, "app.js"), format: "iife", charset: "utf8" }),
]);
rmSync(tvCss);

const html = readFileSync(join(ui, "index.html"), "utf8")
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace('content="/api/relay"', 'content="https://film.wis237.online/api/relay"')
  .replace(/<script type="module" src="app\.js"><\/script>/, '<script src="shim.js"></script>\n  <script src="app.js"></script>');
if (!html.includes('src="shim.js"')) throw new Error("index.html no longer loads app.js the expected way");
writeFileSync(join(dist, "index.html"), html);
const info = JSON.parse(readFileSync(join(here, "appinfo.json"), "utf8"));
if (process.env.WISTV_VERSION) info.version = process.env.WISTV_VERSION;
writeFileSync(join(dist, "appinfo.json"), JSON.stringify(info, null, 2));
for (const name of ["icon.png", "largeIcon.png"]) cpSync(join(here, name), join(dist, name));
