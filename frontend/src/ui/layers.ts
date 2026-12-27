import { MOTION } from "../brand";

/* Ustki oynalar: bitta stek, Esc, fokus ichkarida qoladi va joyiga qaytadi. Menyu, bildirish, tasdiqlash. */
type Layer = { node: HTMLElement; close: () => void };
const stack: Layer[] = [];
const FOC = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';
let menuOff: ((back?: boolean) => void) | null = null, menuAt: Element | null = null;

export function mount(node: HTMLElement, scrim: HTMLElement, close: () => void, focus?: string): () => void {
  const back = document.activeElement as HTMLElement | null, me = { node, close };
  stack.push(me);
  document.documentElement.style.overflow = "hidden";
  void node.offsetWidth;
  const raf = requestAnimationFrame(() => {
    scrim.classList.add("is-open"); node.classList.add("is-open");
    const f = node.querySelector<HTMLElement>(focus || "[data-focus]") || node;
    if (f === node) node.tabIndex = -1;
    f.focus({ preventScroll: true });
  });
  // telefonda pastga surib yopish
  let y0: number | null = null, dy = 0;
  const head = [node.querySelector<HTMLElement>(".grab"), node.querySelector<HTMLElement>(".drawer-h")].filter(Boolean) as HTMLElement[];
  const st = (e: TouchEvent) => { if (innerWidth < 768) { y0 = e.touches[0].clientY; dy = 0; node.style.transition = "none"; } };
  const mv = (e: TouchEvent) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); node.style.transform = `translateY(${dy}px)`; };
  const en = () => { if (y0 == null) return; y0 = null; node.style.transition = ""; node.style.transform = ""; if (dy > 90) close(); };
  if (node.querySelector(".grab")) head.forEach((h) => { h.addEventListener("touchstart", st, { passive: true }); h.addEventListener("touchmove", mv, { passive: true }); h.addEventListener("touchend", en); h.addEventListener("touchcancel", en); });
  let gone = false;
  return () => {
    if (gone) return; gone = true;
    cancelAnimationFrame(raf);
    const i = stack.indexOf(me); if (i >= 0) stack.splice(i, 1);
    scrim.classList.remove("is-open"); node.classList.remove("is-open");
    if (!stack.length) document.documentElement.style.overflow = "";
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
}

addEventListener("keydown", (e) => {
  const top = stack[stack.length - 1];
  if (e.key === "Escape") { if (menuOff) { menuOff(); e.stopPropagation(); } else if (top) { top.close(); e.stopPropagation(); } return; }
  if (e.key !== "Tab" || !top) return;
  const f = [...top.node.querySelectorAll<HTMLElement>(FOC)].filter((x) => x.offsetParent), a = document.activeElement;
  if (!f.length) return e.preventDefault();
  if (e.shiftKey && (a === f[0] || a === top.node)) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && a === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
}, true);
// sahifa almashganda ochiq qolgan oynalar yopiladi
addEventListener("popstate", () => { menuOff?.(false); [...stack].reverse().forEach((l) => l.close()); });
export const anyOpen = () => stack.length > 0;

const el = <T extends HTMLElement>(tag: string, cls = "", text = "") => { const n = document.createElement(tag) as T; if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const icon = (name: string, cls = "") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use"); s.setAttribute("class", `ic ${cls}`.trim()); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", `#i-${name}`); s.append(u); return s; };

/* ---------- bildirish ---------- */
let box: HTMLElement | null = null;
export function toast(text: string, o: { bad?: boolean; action?: string; onAction?: () => void } = {}) {
  if (!box) { box = el("div", "toasts"); box.setAttribute("aria-live", "polite"); document.body.append(box); }
  while (box.children.length > 2) box.firstChild!.remove();
  const t = el("div", "toast" + (o.bad ? " is-bad" : ""));
  t.append(el("span", "grow", text));
  const off = () => { t.classList.add("is-out"); setTimeout(() => t.remove(), 220); };
  if (o.action) { const b = el("button", "btn btn-quiet btn-sm", o.action); b.onclick = () => { off(); o.onAction?.(); }; t.append(b); }
  box.append(t);
  let id = setTimeout(off, o.action ? 8000 : 5000);
  t.onmouseenter = () => clearTimeout(id); t.onmouseleave = () => { id = setTimeout(off, 1600); };
}

/* ---------- xavfli yoki muhim ish oldidan so'rash ---------- */
export function confirm(o: { title: string; text: string; ok: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((res) => {
    const scrim = el("div", "scrim"), n = el("div", "dialog"), h = el("h2", "", o.title), f = el("div", "dialog-f");
    n.setAttribute("role", "alertdialog"); n.setAttribute("aria-modal", "true"); n.setAttribute("aria-label", o.title);
    const no = el("button", "btn btn-quiet", o.cancel ?? "Bekor qilish"), yes = el("button", `btn ${o.danger ? "btn-danger-fill" : "btn-gold"}`, o.ok);
    (o.danger ? no : yes).dataset.focus = "";
    f.append(no, yes); n.append(h, el("p", "", o.text), f); document.body.append(scrim, n);
    let done = false, un = () => {};
    const end = (v: boolean) => { if (done) return; done = true; un(); setTimeout(() => { scrim.remove(); n.remove(); }, 320); res(v); };
    un = mount(n, scrim, () => end(false));
    scrim.onclick = no.onclick = () => end(false); yes.onclick = () => end(true);
  });
}

/* ---------- menyu ---------- */
export type Item = { t: string; ic?: string; on?: boolean; bad?: boolean; av?: string; f: () => void } | "-";
export function menu(a: HTMLElement, items: Item[], o: { side?: "right"; wide?: boolean } = {}) {
  if (menuOff) { const same = menuAt === a; menuOff(); if (same) return; }
  const n = el("div", "menu dv-menu"), btns: HTMLButtonElement[] = [];
  n.setAttribute("role", "menu");
  for (const x of items) {
    if (x === "-") { n.append(document.createElement("hr")); continue; }
    const b = el<HTMLButtonElement>("button", "menu-i" + (x.bad ? " is-bad" : ""));
    b.setAttribute("role", x.on == null ? "menuitem" : "menuitemradio"); if (x.on != null) b.setAttribute("aria-checked", String(x.on));
    if (x.av) b.append(el("span", "mono-av mono-av-sm", x.av)); if (x.ic) b.append(icon(x.ic));
    b.append(el("span", "grow", x.t)); b.onclick = () => { off(); x.f(); }; btns.push(b); n.append(b);
  }
  document.body.append(n);
  const r = a.getBoundingClientRect(), z = 6; if (o.wide) n.style.minWidth = r.width + "px";
  const b = n.getBoundingClientRect(), right = o.side === "right"; let x = right ? r.right + z : r.left, y = right ? r.top : r.bottom + z;
  if (x + b.width > innerWidth - 8) x = Math.max(8, r.right - b.width);
  if (y + b.height > innerHeight - 8) y = Math.max(8, right ? innerHeight - b.height - 8 : r.top - b.height - z);
  n.style.left = x + "px"; n.style.top = y + "px"; a.setAttribute("aria-expanded", "true");
  (btns.find((q) => q.getAttribute("aria-checked") === "true") || btns[0])?.focus({ preventScroll: true });
  const out = (e: Event) => { const t = e.target as Node; if (!n.contains(t) && !a.contains(t)) off(false); };
  const off = (back = true) => { menuOff = menuAt = null; n.remove(); removeEventListener("pointerdown", out, true); removeEventListener("scroll", out, true); if (a.isConnected) { a.setAttribute("aria-expanded", "false"); if (back) a.focus({ preventScroll: true }); } };
  menuOff = off; menuAt = a; setTimeout(() => { if (menuOff !== off) return; addEventListener("pointerdown", out, true); addEventListener("scroll", out, true); });
  n.onkeydown = (e) => { const i = btns.indexOf(document.activeElement as HTMLButtonElement); if (e.key === "ArrowDown") { btns[(i + 1) % btns.length].focus(); e.preventDefault(); } if (e.key === "ArrowUp") { btns[(i - 1 + btns.length) % btns.length].focus(); e.preventDefault(); } if (e.key === "Tab") off(); };
}

/* ---------- nusxalash ---------- */
export async function copy(text: string, btn?: Element | null, msg = "Nusxalandi"): Promise<boolean> {
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch {
    const t = el<HTMLTextAreaElement>("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; (stack[stack.length - 1]?.node ?? document.body).append(t); t.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; } t.remove();
  }
  if (!ok) toast("Nusxalab boʻlmadi. Matnni belgilab, Ctrl+C bosing.", { bad: true });
  else if (btn?.isConnected) MOTION.copied(btn); else toast(msg);
  return ok;
}
