import "core-js/stable";

window.__wistvLg = true;
document.documentElement.classList.add("lg");

for (const proto of [Element.prototype, Document.prototype, DocumentFragment.prototype]) {
  if (!proto.replaceChildren) proto.replaceChildren = function (...kids) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...kids);
  };
}

const press = (key) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const playing = () => { const v = document.querySelector("#wv video"); return !!v && !v.paused; };
const leave = () => {
  const sys = window.webOSSystem || window.PalmSystem;
  if (sys?.platformBack) sys.platformBack();
  else window.close();
};
const KEYS = {
  461: () => { if (!window.__wistvBack?.()) leave(); },
  415: () => { if (!playing()) press("k"); },
  19: () => { if (playing()) press("k"); },
  10252: () => press("k"),
  413: () => { if (document.body.classList.contains("web-playing")) press("Backspace"); },
  412: () => press("j"),
  417: () => press("l"),
  33: () => press("ChannelUp"),
  34: () => press("ChannelDown"),
};
window.addEventListener("keydown", (e) => {
  const run = e.isTrusted && KEYS[e.keyCode];
  if (!run) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  run();
}, true);

const flexGap = () => {
  const box = document.createElement("div");
  box.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
  box.append(document.createElement("div"), document.createElement("div"));
  document.documentElement.append(box);
  const ok = box.scrollHeight === 1;
  box.remove();
  return ok;
};
if (!flexGap()) document.documentElement.classList.add("nogap");

if (!window.CSS?.supports?.("aspect-ratio", "1")) {
  const rules = window.__wistvRatios || [];
  const fit = (el) => {
    if (!el.isConnected) return;
    let ratio = 0;
    for (const [sel, r] of rules) { try { if (el.matches(sel)) ratio = r; } catch (e) {} }
    const w = el.getBoundingClientRect().width;
    if (!ratio || !w) return;
    const want = `${(el.offsetWidth / ratio).toFixed(2)}px`;
    if (el.style.height !== want) el.style.height = want;
  };
  const sizes = new ResizeObserver((list) => list.forEach((x) => fit(x.target)));
  const all = rules.map(([sel]) => sel).join(",");
  const add = (root) => {
    if (!all || root.nodeType !== 1) return;
    if (root.matches(all)) sizes.observe(root);
    root.querySelectorAll(all).forEach((el) => sizes.observe(el));
  };
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(add))).observe(document.documentElement, { childList: true, subtree: true });
  add(document.documentElement);
}
