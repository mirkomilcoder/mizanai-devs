import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CURVE, MOTION } from "../brand";
import type { ApiErr } from "../lib/api";
import { digits, isAbroad, nice, niceTo, num, operator, recipient } from "../lib/format";
import type { MStatus } from "../lib/types";
import { copy, mount, toast } from "./layers";

export const Ic = ({ n, c = "" }: { n: string; c?: string }) => <svg className={c ? `ic ${c}` : "ic"} aria-hidden="true"><use href={`#i-${n}`} /></svg>;
export const Html = ({ h, c, tag: T = "span" }: { h: string; c?: string; tag?: "span" | "div" }) => <T className={c} dangerouslySetInnerHTML={{ __html: h }} />;

/* ---------- pul: qiymat o'zgarsa raqam aylanib keladi ---------- */
export function Money({ v, c, unit = "soʻm", tag: T = "b" }: { v: number; c?: string; unit?: string; tag?: "b" | "div" | "span" }) {
  const r = useRef<HTMLElement>(null), was = useRef<number | null>(null);
  useLayoutEffect(() => {
    const e = r.current!, old = was.current; was.current = v;
    if (old !== null && old !== v) { MOTION.count(e, old, v, { unit }); return; }
    if (old === v && e.firstChild) return;
    const u = document.createElement("span"); u.className = "unit"; u.textContent = unit; e.replaceChildren(document.createTextNode(num(v)), u);
  }, [v, unit]);
  return <T ref={r as never} className={c} />;
}

/* ---------- tugma: ish ketayotganda ikkinchi bosish o'tmaydi ---------- */
type Btn = { k?: string; busy?: boolean; children: ReactNode; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => unknown; type?: "button" | "submit"; disabled?: boolean; label?: string; attr?: Record<string, unknown> };
export function B({ k = "", busy, children, onClick, type = "button", disabled, label, attr }: Btn) {
  const [self, setSelf] = useState(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const on = busy || self;
  return <button {...attr} type={type} className={`btn ${k}`.trim()} disabled={disabled} aria-busy={on || undefined} aria-label={label} onClick={(e) => {
    if (on) { e.preventDefault(); return; }
    const r = onClick?.(e); if (r instanceof Promise) { setSelf(true); void r.catch((x: ApiErr) => toast(x.message, { bad: true })).finally(() => live.current && setSelf(false)); }
  }}>{on || k.includes("btn-gold") ? <span>{children}</span> : children}</button>;
}
export const CopyBtn = ({ text, k = "btn-gold", children = "Nusxalash", onDone, icon = true }: { text: string; k?: string; children?: ReactNode; onDone?: () => void; icon?: boolean }) =>
  <button type="button" className={`btn ${k}`} onClick={async (e) => { if (await copy(text, e.currentTarget)) onDone?.(); }}>{icon && <Ic n="copy" />}{children}</button>;

/* ---------- maydonlar ---------- */
type FieldP = { label?: ReactNode; extra?: ReactNode; err?: string; hint?: ReactNode; c?: string; pre?: ReactNode; suf?: ReactNode; lg?: boolean; tail?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "className">;
export function Field({ label, extra, err, hint, c = "", pre, suf, lg, tail, ...p }: FieldP) {
  const id = useId();
  return <div className={`field ${err ? "is-bad" : ""} ${c}`}>
    {label && <label className="field-l" htmlFor={id}><span>{label}</span>{extra}</label>}
    <div className={`control${lg ? " control-lg" : ""}`}>{pre && <span className="control-pre">{pre}</span>}<input autoComplete="off" {...p} id={id} aria-invalid={err ? true : undefined} aria-describedby={err || hint ? id + "e" : undefined} />{suf && <span className="control-suf">{suf}</span>}{tail}</div>
    {err ? <p className="field-e" id={id + "e"} role="alert">{err}</p> : hint ? <p className="field-h" id={id + "e"}>{hint}</p> : null}
  </div>;
}
export function Area({ label, err, hint, extra, value, onChange, rows = 4, max, ph, focus }: { label: string; err?: string; hint?: ReactNode; extra?: ReactNode; value: string; onChange: (v: string) => void; rows?: number; max?: number; ph?: string; focus?: boolean }) {
  const id = useId();
  return <div className={`field ${err ? "is-bad" : ""}`}><label className="field-l" htmlFor={id}><span>{label}</span>{extra}</label>
    <div className="control control-area"><textarea id={id} rows={rows} maxLength={max} placeholder={ph} value={value} data-focus={focus || undefined} aria-invalid={err ? true : undefined} onChange={(e) => onChange(e.target.value)} /></div>
    {err ? <p className="field-e" role="alert">{err}</p> : hint ? <p className="field-h">{hint}</p> : null}</div>;
}
/** Telefon kiritish: yozilishi bilan 90 742 18 06 ko'rinishiga keladi, kursor sakramaydi. */
export function telChange(e: React.ChangeEvent<HTMLInputElement>, set: (d: string) => void, abroad = false) {
  const i = e.target, v = i.value, at = i.selectionStart ?? v.length, out = abroad && isAbroad(v), all = v.replace(/\D/g, ""), cut = !out && all.length > 9 && all.startsWith("998") ? 3 : 0;
  let n = Math.max(0, v.slice(0, at).replace(/\D/g, "").length - cut);
  const d = out ? recipient(v) : cut ? all.slice(3, 12) : all.slice(0, 9), t = out ? niceTo(d) : nice(d); let k = 0;
  while (k < t.length && n > 0) { if (/\d/.test(t[k])) n--; k++; }
  if (at >= v.length) k = t.length;
  set(d);
  requestAnimationFrame(() => { if (document.activeElement === i) i.setSelectionRange(k, k); });
}
export const Tel = ({ v, set, ...p }: { v: string; set: (d: string) => void } & Omit<FieldP, "value" | "onChange">) =>
  <Field type="tel" inputMode="tel" autoComplete="tel-national" placeholder="90 123 45 67" pre="+998" suf={operator(v)} {...p} value={nice(digits(v))} onChange={(e) => telChange(e, set)} />;
/** Kod oluvchi: odatda +998, boshida + yozilsa istalgan davlat raqami. */
export const TelTo = ({ v, set, ...p }: { v: string; set: (d: string) => void } & Omit<FieldP, "value" | "onChange">) =>
  <Field type="tel" inputMode="tel" autoComplete="off" placeholder="90 123 45 67" pre={isAbroad(v) ? undefined : "+998"} suf={isAbroad(v) ? undefined : operator(v)} hint="Boshqa davlat raqamini + bilan yozing" {...p} value={niceTo(v)} onChange={(e) => telChange(e, set, true)} />;
export function Pass({ show, setShow, ...p }: { show: boolean; setShow: (v: boolean) => void } & FieldP) {
  return <Field {...p} type={show ? "text" : "password"} tail={<button type="button" className="btn btn-quiet btn-icon btn-sm" aria-label={show ? "Parolni yashirish" : "Parolni koʻrsatish"} aria-pressed={show} onClick={() => setShow(!show)}><Ic n={show ? "eye-off" : "eye"} /></button>} />;
}
export const Switch = ({ on, set, label, small, disabled }: { on: boolean; set: (v: boolean) => void; label: string; small?: string; disabled?: boolean }) =>
  <label className="switch switch-row"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /><span>{label}{small && <small>{small}</small>}</span></label>;
export const Seg = <T extends string | number>({ v, set, items, label, c = "" }: { v: T; set: (v: T) => void; items: [T, string][]; label: string; c?: string }) =>
  <div className={`seg ${c}`} role="group" aria-label={label}>{items.map(([k, n]) => <button key={k} type="button" aria-pressed={k === v} onClick={() => set(k)}>{n}</button>)}</div>;
export const Chips = <T extends string>({ v, set, items, label, c = "" }: { v: T; set: (v: T) => void; items: [T, string, (number | string)?][]; label: string; c?: string }) =>
  <div className={`chips ${c}`} role="group" aria-label={label}>{items.map(([k, n, x]) => <button key={k} type="button" className="chip" aria-pressed={k === v} onClick={() => set(k)}>{n}{x ? <span className="count">{x}</span> : null}</button>)}</div>;
export function Search({ v, set, ph, label }: { v: string; set: (v: string) => void; ph: string; label: string }) {
  const [t, setT] = useState(v), tm = useRef(0), sent = useRef(v);
  useEffect(() => { if (v !== sent.current) { sent.current = v; setT(v); } }, [v]);
  useEffect(() => () => clearTimeout(tm.current), []);
  return <div className="control"><Ic n="search" c="ic-sm" /><input type="search" autoComplete="off" placeholder={ph} aria-label={label} value={t} onChange={(e) => { const x = e.target.value; setT(x); clearTimeout(tm.current); tm.current = window.setTimeout(() => { sent.current = x; set(x); }, 250); }} /></div>;
}

/* ---------- sahifa ---------- */
export const Head = ({ title, p, act, back, children }: { title: ReactNode; p?: ReactNode; act?: ReactNode; back?: ReactNode; children?: ReactNode }) =>
  <header className="page-head"><div>{back}<h1>{title}</h1>{p && <p>{p}</p>}{children}</div>{act && <div className="page-act">{act}</div>}</header>;
export const Plane = ({ children }: { children: ReactNode }) => <div className="plane"><div className="page">{children}</div></div>;
export const Sec = ({ h, x, children, c = "", id }: { h: string; x?: ReactNode; children: ReactNode; c?: string; id?: string }) =>
  <section className={`section ${c}`} id={id}><div className="section-h"><h2>{h}</h2>{x}</div>{children}</section>;

/* ---------- holatlar ---------- */
const Art = ({ bad }: { bad?: boolean }) => <svg className="empty-art" viewBox="0 0 240 56" aria-hidden="true"><path d="M2 50C70 14 170 14 238 50" /><path d={bad ? "M104 23.3C110 23 130 23 136 23.3" : "M62 28.5C80 24.5 98 23 120 23"} /></svg>;
export const Empty = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => <div className="empty"><Art /><h3>{title}</h3><p>{text}</p>{children}</div>;
export const Fail = ({ e, retry, title = "Sahifa ochilmadi" }: { e?: ApiErr; retry: () => unknown; title?: string }) => <div className="empty is-bad"><Art bad /><h3>{title}</h3><p>{e?.message ?? "Internet aloqasini tekshiring va qayta urinib koʻring."}</p><B onClick={retry}>Qayta urinish</B></div>;
const Sk = ({ w, c = "" }: { w: string; c?: string }) => <span className={`sk ${c}`} style={{ width: w }} />;
export function Wait({ k = "table" }: { k?: "table" | "form" | "stats" | "list" }) {
  // tez javobda skelet miltillamasin
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 180); return () => clearTimeout(t); }, []);
  return <div className="dv-loading" aria-busy="true" style={{ visibility: on ? "visible" : "hidden" }}><Html tag="div" c="loader-page" h={CURVE.loader()} />
    {k === "table" ? <div className="stack stack-6" aria-hidden="true">{[88, 72, 80, 64, 76, 68, 84].map((w, i) => <div key={i} className="row row-between dv-skr"><span className="row grow"><Sk w={18 + (i % 3) * 3 + "%"} /><Sk w={w * 0.5 + "%"} /></span><Sk w="4.5rem" /></div>)}</div>
      : k === "form" ? <div className="duo" aria-hidden="true"><div className="stack stack-6"><Sk w="30%" /><Sk w="100%" c="sk-ctl" /><Sk w="24%" /><Sk w="100%" c="sk-ctl" /><Sk w="100%" c="sk-area" /></div><div className="stack"><Sk w="100%" c="sk-tall" /></div></div>
        : k === "stats" ? <div className="stack stack-8" aria-hidden="true"><div className="row row-top dv-skf"><Sk w="30%" c="sk-fig" /><Sk w="22%" c="sk-fig" /></div><Sk w="100%" c="sk-chart" /></div>
          : <div className="stack stack-6" aria-hidden="true">{[60, 48, 54, 40].map((w) => <div key={w} className="row"><Sk w="2.5rem" c="sk-round" /><span className="grow stack stack-2"><Sk w={w + "%"} /><Sk w={w * 0.6 + "%"} /></span></div>)}</div>}
  </div>;
}
export const Notice = ({ k = "", ic = "info", title, children, act }: { k?: string; ic?: string; title: ReactNode; children?: ReactNode; act?: ReactNode }) =>
  <div className={`notice ${k}`} role="status"><Ic n={ic} /><div className="notice-t"><b>{title}</b>{children && <p>{children}</p>}{act && <div className="notice-a">{act}</div>}</div></div>;

export const ST: Record<MStatus, [string, string]> = { queued: ["Navbatda", "st-wait"], sent: ["Yuborildi", "st-wait"], delivered: ["Yetdi", "st-ok"], read: ["Oʻqildi", "st-ok"], failed: ["Yetmadi", "st-bad"] };
export const St = ({ s, c = "" }: { s: MStatus; c?: string }) => <span className={`st ${ST[s][1]} ${c}`}>{ST[s][0]}</span>;

/* ---------- jadval qatori: bosish, Enter, strelka ---------- */
export const row = (open: () => void) => ({
  tabIndex: 0, onClick: () => { if (!getSelection()?.toString()) open(); },
  onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === "Enter") open();
    const s = e.key === "ArrowDown" ? e.currentTarget.nextElementSibling : e.key === "ArrowUp" ? e.currentTarget.previousElementSibling : null;
    if (s) { e.preventDefault(); (s as HTMLElement).focus(); }
  },
});

/* ---------- yon oyna va dialog ---------- */
const Ctx = createContext<() => void>(() => {});
export const useClose = () => useContext(Ctx);
function Layer({ render, onClose, focus, guard }: { render: (ref: React.RefObject<HTMLElement | null>, close: () => void) => ReactNode; onClose: () => void; focus?: string; guard?: () => boolean }) {
  const node = useRef<HTMLElement>(null), scrim = useRef<HTMLDivElement>(null), un = useRef(() => {}), shut = useRef(false), cb = useRef(onClose), gd = useRef(guard);
  cb.current = onClose; gd.current = guard;
  const close = useCallback(() => { if (shut.current || (gd.current && !gd.current())) return; shut.current = true; un.current(); setTimeout(() => cb.current(), MOTION.calm() ? 0 : 260); }, []);
  useLayoutEffect(() => { shut.current = false; un.current = mount(node.current!, scrim.current!, close, focus); return () => un.current(); }, [close, focus]);
  // React sinfni qayta yozganda (yuklanish tugab, mazmun kelganda) ochiq holat yo'qolmaydi
  useLayoutEffect(() => { const n = node.current; if (!shut.current && scrim.current?.classList.contains("is-open")) n?.classList.add("is-open"); });
  return createPortal(<Ctx.Provider value={close}><div className="scrim" ref={scrim} onClick={close} />{render(node, close)}</Ctx.Provider>, document.body);
}
export function Drawer({ title, sub, foot, children, onClose, focus, c = "", guard }: { title: ReactNode; sub?: ReactNode; foot?: ReactNode; children: ReactNode; onClose: () => void; focus?: string; c?: string; guard?: () => boolean }) {
  const id = useId();
  return <Layer onClose={onClose} focus={focus} guard={guard} render={(ref, close) => <aside ref={ref} className={`drawer ${c}`} role="dialog" aria-modal="true" aria-labelledby={id}><span className="grab" />
    <div className="drawer-h"><div><h2 id={id}>{title}</h2>{sub && <div className="t-2">{sub}</div>}</div><button type="button" className="btn btn-quiet btn-icon" aria-label="Yopish" onClick={close}><Ic n="x" /></button></div>
    <div className="drawer-b stack stack-8">{children}</div>{foot && <div className="drawer-f">{foot}</div>}</aside>} />;
}
export const Dialog = ({ label, children, onClose, focus, guard }: { label: string; children: ReactNode; onClose: () => void; focus?: string; guard?: () => boolean }) =>
  <Layer onClose={onClose} focus={focus} guard={guard} render={(ref) => <div ref={ref as never} className="dialog" role="dialog" aria-modal="true" aria-label={label}>{children}</div>} />;
export const CloseBtn = ({ k = "btn-quiet", children = "Yopish" }: { k?: string; children?: ReactNode }) => { const c = useClose(); return <button type="button" className={`btn ${k}`} onClick={c}>{children}</button>; };

/* ---------- grafiklar ---------- */
export function Curve({ draw, dep, c }: { draw: (e: HTMLDivElement) => void; dep: string; c?: string }) {
  const r = useRef<HTMLDivElement>(null);
  useEffect(() => { if (r.current) draw(r.current); }, [dep]);
  return <div ref={r} className={c} />;
}
export const phoneW = () => innerWidth < 768;
