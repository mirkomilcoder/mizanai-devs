import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { get } from "./lib/api";
import { phone } from "./lib/format";
import { go } from "./lib/router";
import { getState, ls, setState, useMe, useStore } from "./lib/store";
import type { Msg, Paged } from "./lib/types";
import { ADM, DEV, setMode, TG } from "./Shell";
import { Ic, St } from "./ui/kit";
import { mount } from "./ui/layers";

type Cmd = { t: string; k?: string; d?: string; ic: string; f: () => void; e?: React.ReactNode; once?: boolean };
const norm = (t: string) => t.toLowerCase().replace(/[ʻʼ‘’'`]/g, "");

export function Palette({ onClose, newProject }: { onClose: () => void; newProject: () => void }) {
  const me = useMe(), mode = useStore((s) => s.mode), theme = useStore((s) => s.theme), [q, setQ] = useState(""), [at, setAt] = useState(0), [ms, setMs] = useState<Msg[]>([]);
  const node = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), shut = useRef(() => {});
  useEffect(() => { let un = () => {}; const c = () => { un(); setTimeout(onClose, 160); }; shut.current = c; un = mount(node.current!, scrim.current!, c, "input"); return () => un(); }, [onClose]);
  const all = useMemo<Cmd[]>(() => {
    const to = (p: string) => () => go(p), test = mode === "test";
    return [
      { t: "Telegram orqali kod yuborish", k: "verification tasdiqlash jonatish xabar yubor", ic: "send", f: to("/telegram") }, { t: "Yangi kalit yaratish", k: "api key token kalit", ic: "key", f: to("/kalitlar?yangi=1") }, { t: "Balansni toʻldirish", k: "pul tolov hisob toldir", ic: "wallet", f: to("/balans") },
      { t: test ? "Jonli rejimga oʻtish" : "Test rejimiga oʻtish", k: "test sinov jonli rejim", ic: "bug", f: () => setMode(test ? "live" : "test") }, { t: theme === "dark" ? "Yorugʻ koʻrinish" : "Qorongʻi koʻrinish", k: "tema dark light qorongi yorug rang", ic: theme === "dark" ? "sun" : "moon", f: () => setState({ theme: theme === "dark" ? "light" : "dark" }) },
      { t: "Yangi loyiha", k: "project qoshish", ic: "plus", f: newProject }, ...me.projects.filter((p) => p.id !== getState().project).map((p) => ({ t: `${p.name} loyihasiga oʻtish`, k: "loyiha almashtirish project", ic: "folder", f: () => setState({ project: p.id }) })),
      { t: "Bosh sahifa", k: "asosiy home", ic: "home", f: to("/") }, ...TG.slice(1).map(([p, n]) => ({ t: `Telegram: ${n.toLowerCase()}`, k: p.endsWith("tarix") ? "yuborilgan xabarlar" : "hisobot grafik", ic: "telegram", f: to(p) })), ...DEV.map(([p, n, ic]) => ({ t: n, k: p === "/hujjatlar" ? "qollanma docs kod" : p === "/loglar" ? "sorovlar xato" : "", ic, f: to(p) })),
      { t: "Balans tarixi", k: "pul xarajat", ic: "wallet", f: to("/balans") }, { t: "Profil", k: "sozlama parol", ic: "user", f: to("/profil") }, { t: "Yordam", k: "savol javob support faq muammo xato", ic: "help", f: to("/yordam") }, { t: "Birinchi qadamlar", k: "boshlash yangi", ic: "play", f: to("/boshlash") },
      ...(me.user.role === "admin" ? ADM.map(([p, n, ic]) => ({ t: `Admin: ${n.toLowerCase()}`, k: "admin boshqaruv foydalanuvchi balans", ic, f: to(p) })) : []),
    ];
  }, [me, mode, theme, newProject]);
  const s = q.trim(), d = s.replace(/\D/g, ""), isNum = d.length >= 3 && d.length >= s.replace(/[\s+()-]/g, "").length;
  useEffect(() => {
    if (!isNum && !s.startsWith("tg_")) { setMs([]); return; }
    let on = true; const t = setTimeout(() => { get<Paged<Msg>>(`/panel/messages?q=${encodeURIComponent(s)}`).then((r) => on && setMs(r.items.slice(0, 5)), () => {}); }, 200);
    return () => { on = false; clearTimeout(t); };
  }, [s, isNum]);
  const groups = useMemo<[string, Cmd[]][]>(() => {
    const g: [string, Cmd[]][] = [], nq = norm(s);
    if (!s) { let last: string[] = []; try { last = JSON.parse(ls.get("son") || "[]"); } catch { /* buzilgan yozuv */ } const r = last.map((t) => all.find((x) => x.t === t)).filter((x): x is Cmd => !!x).slice(0, 3); if (r.length) g.push(["Oxirgi", r]); g.push(["Amallar", all.slice(0, 5).filter((x) => !r.includes(x))]); return g; }
    if (isNum) { const full = d.replace(/^998/, ""); if (full.length === 9) g.push(["Shu raqamga", [{ t: `${phone(full)} ga kod yuborish`, ic: "telegram", f: () => go(`/telegram?to=${full}`), once: true }]]); } else {
      const sc = (x: Cmd) => { const t = norm(x.t), k = norm(x.k ?? ""); return t.startsWith(nq) ? 0 : t.split(/[\s:]+/).some((w) => w.startsWith(nq)) ? 1 : t.includes(nq) ? 2 : k.includes(nq) ? 3 : nq.split(" ").every((w) => (t + " " + k).includes(w)) ? 4 : 9; };
      const m = all.map((x) => [sc(x), x] as const).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 7).map((x) => x[1]); if (m.length) g.push(["Boʻlim va amallar", m]);
    }
    if (ms.length) g.push(["Xabarlar", ms.map((m) => ({ t: phone(m.to), d: `Kod ${m.code}`, ic: "telegram", e: <St s={m.status} />, f: () => go(`/telegram/tarix?id=${m.id}`), once: true }))]);
    return g;
  }, [s, d, isNum, all, ms]);
  const rows = groups.flatMap((g) => g[1]);
  useEffect(() => setAt(0), [s]);
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [at]);
  const run = (i: number) => { const x = rows[i]; if (!x) return; if (!x.once) { let l: string[] = []; try { l = JSON.parse(ls.get("son") || "[]"); } catch { /* */ } ls.set("son", JSON.stringify([x.t, ...l.filter((t) => t !== x.t)].slice(0, 5))); } shut.current(); x.f(); };
  let i = 0;
  return createPortal(<><div className="scrim" ref={scrim} onClick={() => shut.current()} /><div className="cmd" ref={node} role="dialog" aria-modal="true" aria-label="Tezkor qidiruv">
    <div className="cmd-in"><Ic n="search" /><input type="text" role="combobox" aria-expanded="true" aria-controls="cmd-l" aria-activedescendant={`cmd-${at}`} aria-label="Boʻlim, raqam yoki amal" placeholder="Boʻlim, raqam yoki amal" autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" value={q} onChange={(e) => setQ(e.target.value)}
      onKeyDown={(e) => { if (!rows.length) return; if (e.key === "ArrowDown") { setAt((at + 1) % rows.length); e.preventDefault(); } else if (e.key === "ArrowUp") { setAt((at - 1 + rows.length) % rows.length); e.preventDefault(); } else if (e.key === "Enter") { e.preventDefault(); run(at); } }} /><button type="button" className="btn btn-quiet btn-sm" data-close onClick={() => shut.current()}>Yopish</button></div>
    <div className="cmd-l" id="cmd-l" role="listbox" ref={box}>{rows.length ? groups.map(([h, l]) => <div key={h} className="cmd-g" role="group" aria-label={h}><div className="cmd-h">{h}</div>{l.map((x) => { const n = i++; return <div key={x.t + n} id={`cmd-${n}`} className="cmd-i" role="option" aria-selected={n === at} onPointerMove={() => n !== at && setAt(n)} onClick={() => run(n)}><Ic n={x.ic} /><span className="cmd-t"><b>{x.t}</b>{x.d && <span>{x.d}</span>}</span>{x.e}</div>; })}</div>)
      : <div className="cmd-n"><b>“{s}” topilmadi</b><p>Raqamning oxirgi 4 xonasini yozib koʻring.</p></div>}</div>
    <div className="cmd-f only-desk"><span><span className="kbd">↑</span> <span className="kbd">↓</span> tanlash</span><span><span className="kbd">Enter</span> ochish</span><span><span className="kbd">Esc</span> yopish</span></div></div></>, document.body);
}
