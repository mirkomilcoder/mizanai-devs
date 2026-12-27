import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOGO } from "./brand";
import { ROUTES } from "./App";
import { post, useGet, warm } from "./lib/api";
import { initials, som } from "./lib/format";
import { refreshMe } from "./lib/me";
import { go, link } from "./lib/router";
import { getState, setState, useMe, useStore } from "./lib/store";
import type { HomeT, Me, Mode, Ticket } from "./lib/types";
import { Palette } from "./Palette";
import { B, CloseBtn, Dialog, Drawer, Empty, Field, Ic, Money, phoneW } from "./ui/kit";
import { anyOpen, menu, toast, type Item } from "./ui/layers";

export const TG = [["/telegram", "Yuborish"], ["/telegram/tarix", "Tarix"], ["/telegram/statistika", "Statistika"]] as const;
export const DEV = [["/kalitlar", "API kalitlar", "key"], ["/webhook", "Webhook", "webhook"], ["/loglar", "Loglar", "logs"], ["/hujjatlar", "Hujjatlar", "docs"]] as const;
export const SOON = [["sms", "SMS", "sms"], ["whatsapp", "WhatsApp", "whatsapp"], ["email", "Email", "email"], ["tolovlar", "Toʻlovlar", "kassa"]] as const;
export const ADM = [["/admin", "Umumiy", "home"], ["/admin/foydalanuvchilar", "Foydalanuvchilar", "users"], ["/admin/xabarlar", "Xabarlar", "telegram"], ["/admin/tolovlar", "Toʻlovlar", "card"], ["/admin/murojaatlar", "Murojaatlar", "help"], ["/admin/sozlamalar", "Sozlamalar", "settings"], ["/admin/jurnal", "Jurnal", "history"]] as const;
const TABS = [["/", "Bosh sahifa", "home"], ["/xizmatlar", "Xizmatlar", "grid"], ["/balans", "Balans", "wallet"], ["/profil", "Profil", "user"]] as const;
const ATABS = [["/admin", "Umumiy", "home"], ["/admin/foydalanuvchilar", "Odamlar", "users"], ["/admin/murojaatlar", "Murojaat", "help"], ["/admin/xabarlar", "Xabarlar", "telegram"]] as const;
const DATA: Record<string, string> = { "/": "/panel/home", "/telegram/tarix": "/panel/messages?status=&q=", "/telegram/statistika": "/panel/stats?days=7", "/kalitlar": "/panel/keys", "/webhook": "/panel/webhook", "/loglar": "/panel/logs?status=", "/balans": "/panel/ledger?kind=" };

/** Ustiga kelinganda sahifa va ma'lumoti oldindan olinadi */
const hover = (to: string) => ({ onPointerEnter: () => { void ROUTES[to]?.load().catch(() => {}); if (DATA[to]) warm(DATA[to]); } });

export const setMode = (mode: Mode) => { if (mode === getState().mode) return; setState({ mode }); toast(mode === "test" ? "Test rejimi yoqildi. Kod haqiqatda ketmaydi." : "Jonli rejim. Kodlar haqiqiy odamlarga ketadi."); };
export const verifyText = (me: Me) => (me.user.verify === "ok" ? "Tasdiqlangan hisob" : me.user.verify === "pending" ? "Tasdiqlash tekshiruvda" : me.user.verify === "rejected" ? "Tasdiqlash rad etildi" : "Hisob tasdiqlanmagan");

export type Need = { id: string; k: "bad" | "wait" | "ok"; t: string; d: string; to: string };
/** E'tibor kerak ishlar: qo'ng'iroqcha va bosh sahifada bir xil */
export function useNeeds(): Need[] {
  const me = useMe(), h = useGet<HomeT>("/panel/home").data, t = useGet<Ticket[]>("/panel/tickets").data, out: Need[] = [];
  if (me.user.verify === "rejected") out.push({ id: "rej", k: "bad", t: "Tasdiqlash rad etildi", d: me.user.verify_reason || "Maʼlumotni toʻgʻrilab, qayta yuboring.", to: "/profil?b=tasdiq" });
  if (h?.failed_today) out.push({ id: `f${new Date().getDate()}-${h.failed_today}`, k: "bad", t: `Bugun ${h.failed_today} ta kod yetmadi`, d: "Sababini tarixda koʻring. Pul yechilmagan.", to: "/telegram/tarix?status=xato" });
  if (h?.webhook_failed) out.push({ id: `w${h.webhook_failed}`, k: "bad", t: `Webhook ${h.webhook_failed} marta yetmadi`, d: "Serveringiz javob bermagan.", to: "/webhook" });
  if ((me.user.verify === "ok" || !me.require_verify) && me.user.balance < me.price * 20) out.push({ id: `b${me.user.balance < me.price}`, k: me.user.balance < me.price ? "bad" : "wait", t: me.user.balance < me.price ? "Balans tugadi" : "Balans kam qoldi", d: `${som(me.user.balance)}. Jonli kodlar toʻxtab qolmasin.`, to: "/balans" });
  if (me.limit.max > 0 && me.limit.used >= me.limit.max * 0.8) out.push({ id: `l${me.limit.used >= me.limit.max}`, k: "wait", t: me.limit.used >= me.limit.max ? "Kunlik limit tugadi" : "Kunlik limit tugayapti", d: `${me.limit.used} / ${me.limit.max}. Ertaga 00:00 da yangilanadi.`, to: "/profil?b=limit" });
  for (const x of (t ?? []).filter((x) => x.replied_at && Date.now() - +new Date(x.replied_at) < 7 * 864e5).slice(0, 2)) out.push({ id: `t${x.id}`, k: "ok", t: `Javob keldi: ${x.topic}`, d: x.reply.slice(0, 80), to: "/yordam" });
  return out;
}

function NewProject({ onClose }: { onClose: () => void }) {
  const [n, setN] = useState(""), [e, setE] = useState(""), [busy, setBusy] = useState(false);
  return <Dialog label="Yangi loyiha" onClose={onClose} focus="input"><h2>Yangi loyiha</h2><p>Har loyihaning oʻz kalitlari, tarixi va webhook manzili boʻladi. Balans va limit umumiy.</p>
    <form className="stack np-form" noValidate onSubmit={async (ev) => {
      ev.preventDefault(); if (busy) return; if (n.trim().length < 2) return setE("Loyiha nomini yozing.");
      setBusy(true);
      try { const r = await post<{ id: number }>("/panel/projects", { name: n.trim() }); await refreshMe(); setState({ project: r.id }); onClose(); go("/"); toast(`“${n.trim()}” loyihasi yaratildi`); } catch (x) { setE((x as Error).message); setBusy(false); }
    }}><Field label="Loyiha nomi" value={n} maxLength={50} placeholder="Masalan, Doʻkon boti" err={e} onChange={(x) => { setN(x.target.value); setE(""); }} /><div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold" type="submit" busy={busy}>Loyihani yaratish</B></div></form></Dialog>;
}

function Bell({ needs, onClose }: { needs: Need[]; onClose: () => void }) {
  return <Drawer title="Bildirishnomalar" onClose={onClose}>{needs.length ? <div className="list">{needs.map((x) => <button key={x.id} type="button" className="li li-go" onClick={() => { onClose(); go(x.to); }}>
    <span className={`st st-${x.k}`}><span className="vh">{{ bad: "Xato", wait: "Diqqat", ok: "Tayyor" }[x.k]}</span></span><span className="li-t"><b>{x.t}</b><span>{x.d}</span></span></button>)}</div>
    : <Empty title="Yangilik yoʻq" text="Kod yetmasa, balans kamaysa yoki murojaatingizga javob kelsa, shu yerda koʻrinadi." />}</Drawer>;
}

export function Shell({ path, children }: { path: string; children: ReactNode }) {
  const me = useMe(), theme = useStore((s) => s.theme), mini = useStore((s) => s.mini), mode = useStore((s) => s.mode), pid = useStore((s) => s.project);
  const admin = path.startsWith("/admin") && me.user.role === "admin", inTg = path.startsWith("/telegram");
  const [open, setOpen] = useState(false), [grp, setGrp] = useState(inTg), [np, setNp] = useState(false), [bell, setBell] = useState(false), [cmd, setCmd] = useState(false), [tip, setTip] = useState<{ t: string; x: number; y: number } | null>(null);
  const needs = useNeeds(), sig = needs.filter((n) => n.k !== "ok" || n.id[0] === "t").map((n) => n.id).join(), [seen, setSeen] = useState(() => { try { return sessionStorage.getItem("dv.seen") ?? ""; } catch { return ""; } });
  const shell = useRef<HTMLDivElement>(null), p = me.projects.find((x) => x.id === pid) ?? me.projects[0];
  const isMini = () => (mini && innerWidth >= 1024) || (innerWidth < 1024 && !open);
  useEffect(() => { setOpen(false); setTip(null); setGrp((g) => inTg || g); }, [path, inTg]);
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") { e.preventDefault(); setCmd(true); } else if (e.key === "/" && !anyOpen() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")) {
        e.preventDefault(); const f = document.querySelector<HTMLInputElement>("#page input[type=search]"); if (f?.offsetParent) f.focus(); else setCmd(true);
      }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);

  const proj = (e: React.MouseEvent<HTMLButtonElement>) => {
    const items: Item[] = [...me.projects.map((x) => ({ t: x.name, av: initials(x.name), on: x.id === p?.id, f: () => setState({ project: x.id }) })), "-"];
    if (phoneW()) items.push({ t: "Jonli rejim", on: mode === "live", f: () => setMode("live") }, { t: "Test rejimi", on: mode === "test", f: () => setMode("test") }, "-");
    items.push({ t: "Yangi loyiha", ic: "plus", f: () => setNp(true) });
    menu(e.currentTarget, items, { wide: true });
  };
  const projBtn = (c: string) => <button type="button" className={`proj ${c}`} aria-haspopup="menu" aria-expanded="false" aria-label={`Loyiha: ${p?.name}. Almashtirish`} onClick={proj}><span className="mono-av mono-av-sm">{initials(p?.name)}</span><span className="proj-t">{p?.name}</span></button>;
  const nav = (to: string, n: string, ic: string, x?: ReactNode) => <a key={to} className="nav-i" {...link(to)} {...hover(to)} aria-current={path === to ? "page" : undefined}><Ic n={ic} /><span>{n}</span>{x}</a>;
  const tab = admin ? (ATABS.some((t) => t[0] === path) ? path : "/admin") : ["/", "/balans", "/profil"].includes(path) ? path : path === "/yordam" ? "/profil" : "/xizmatlar";
  const over = (e: React.PointerEvent) => {
    const n = (e.target as Element).closest<HTMLElement>(".nav-i,.side-mini,.me,.me-help,.proj"); if (!n || !isMini() || e.pointerType === "touch") return setTip(null);
    const r = n.getBoundingClientRect(); setTip({ t: n.classList.contains("me") ? "Profil" : n.classList.contains("side-mini") ? `Balans: ${som(me.user.balance)}` : n.querySelector("span:not(.mono-av)")?.textContent ?? "", x: r.right + 6, y: r.top + r.height / 2 });
  };
  const wait = useGet<{ pending: number; tickets: number }>(me.user.role === "admin" ? "/admin/overview" : null, { every: admin ? 30000 : 0 }).data;

  return <>
    <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Asosiy qismga oʻtish</a>
    <div className="testbar"><b>Test rejimi</b><span>Kod haqiqatda ketmaydi, balansdan pul yechilmaydi</span><button type="button" onClick={() => setMode("live")}>Jonli rejimga oʻtish</button></div><div className="testframe" />
    <div ref={shell} className={`shell${mini ? " is-mini" : ""}${open ? " is-open" : ""}`}>
      <aside className="side" aria-label="Menyu" onPointerOver={over} onPointerLeave={() => setTip(null)} onClick={() => setTip(null)}>
        <div className="side-head"><a className="side-logo" {...link("/")} aria-label="MIZAN Devs, bosh sahifa" dangerouslySetInnerHTML={{ __html: LOGO.lockup({ size: "nav", theme }) }} />{admin ? <span className="adm-tag"><Ic n="shield" c="ic-sm" /><span>Admin panel</span></span> : projBtn("")}</div>
        <nav className="side-scroll nav" aria-label="Boʻlimlar">{admin ? <>
          {ADM.map(([to, n, ic]) => nav(to, n, ic, to === "/admin/foydalanuvchilar" && wait?.pending ? <span className="nav-n">{wait.pending}</span> : to === "/admin/murojaatlar" && wait?.tickets ? <span className="nav-n">{wait.tickets}</span> : null))}
          <div className="nav-g">{nav("/", "Oʻz panelim", "back")}</div></>
          : <>{nav("/", "Bosh sahifa", "home")}
            <div className="nav-g"><div className="nav-h">Xabarlar</div>
              <button type="button" className={`nav-i${inTg ? " is-within" : ""}`} aria-expanded={grp} aria-controls="ns-tg" {...hover("/telegram")} onClick={(e) => { if (isMini()) return menu(e.currentTarget, TG.map(([to, n]) => ({ t: n, on: path === to, f: () => go(to) })), { side: "right" }); if (grp) setGrp(false); else { setGrp(true); if (!inTg) go("/telegram"); } }}><Ic n="telegram" /><span>Telegram</span></button>
              <div className={`nav-fold${grp ? " is-open" : ""}`} id="ns-tg" inert={!grp}><div className="nav-sub">{TG.map(([to, n]) => <a key={to} className="nav-si" {...link(to)} {...hover(to)} aria-current={path === to ? "page" : undefined}>{n}</a>)}</div></div></div>
            <div className="nav-g"><div className="nav-h">Dasturchi</div>{DEV.map(([to, n, ic]) => nav(to, n, ic))}</div>
            <div className="nav-g nav-soon"><div className="nav-h">Tez orada</div>{SOON.map(([k, n, ic]) => <span key={k} className="nav-i" aria-disabled="true"><Ic n={ic} /><span>{n}</span></span>)}</div>
            {me.user.role === "admin" && <div className="nav-g">{nav("/admin", "Admin panel", "shield", wait && wait.pending + wait.tickets ? <span className="nav-n">{wait.pending + wait.tickets}</span> : null)}</div>}</>}
        </nav>
        <div className="side-foot"><a className="side-mini btn btn-quiet" {...link("/balans")} aria-label="Balans"><Ic n="wallet" /></a>
          {!admin && <div className="side-bal"><a className="side-bal-a" {...link("/balans")} {...hover("/balans")} aria-current={path === "/balans" ? "page" : undefined}><span className="t-micro">Balans</span><Money v={me.user.balance} /></a><button type="button" className="btn btn-sm" onClick={() => go("/balans")}>Toʻldirish</button></div>}
          <div className="me-row"><a className="me" {...link("/profil")} aria-current={path === "/profil" ? "page" : undefined}><span className="mono-av is-round">{initials(me.user.name, me.user.surname)}</span><span className="li-t"><b>{me.user.name} {me.user.surname}</b><span className={me.user.verify === "ok" || !me.require_verify ? "" : "me-warn"}>{verifyText(me)}</span></span></a>
            {!admin && <a className="me-help" {...link("/yordam")} aria-current={path === "/yordam" ? "page" : undefined}><Ic n="help" c="ic-sm" /><span>Yordam</span></a>}</div></div>
      </aside>
      <main className="main" id="main" tabIndex={-1}>
        <header className="topbar">{admin ? <span className="only-phone adm-tag"><Ic n="shield" c="ic-sm" /><span>Admin panel</span></span> : projBtn("only-phone")}
          <button type="button" className="btn btn-quiet btn-icon only-desk nav-toggle" aria-label={mini ? "Menyuni ochish" : "Menyuni yigʻish"} onClick={() => (innerWidth < 1024 ? setOpen(!open) : setState({ mini: !mini }))}><Ic n="panel" /></button>
          <button type="button" className="search-open only-desk" onClick={() => setCmd(true)}><Ic n="search" c="ic-sm" /><span className="clip">Boʻlim, raqam yoki amal</span><span className="kbd">Ctrl K</span></button><span className="grow" />
          {!admin && <div className="seg seg-mode only-desk" role="group" aria-label="Rejim"><button type="button" aria-pressed={mode === "live"} onClick={() => setMode("live")}>Jonli</button><button type="button" aria-pressed={mode === "test"} onClick={() => setMode("test")}>Test</button></div>}
          {admin && <a className="btn btn-quiet btn-sm only-phone" {...link("/")}>Oʻz panelim</a>}
          <button type="button" className="btn btn-quiet btn-icon only-phone" aria-label="Qidirish" onClick={() => setCmd(true)}><Ic n="search" /></button>
          {!admin && <button type="button" className={`btn btn-quiet btn-icon bell${sig === seen || !sig ? " is-seen" : ""}`} aria-label="Bildirishnomalar" onClick={() => { setBell(true); setSeen(sig); try { sessionStorage.setItem("dv.seen", sig); } catch { /* */ } }}><Ic n="bell" /></button>}</header>
        <div id="page">{children}</div>
      </main>
      <nav className="tabbar" aria-label="Asosiy menyu">{(admin ? ATABS : TABS).map(([to, n, ic]) => <a key={to} className="tb" {...link(to)} aria-current={tab === to ? "page" : undefined}><Ic n={ic} />{n}</a>)}</nav>
    </div>
    {tip && <div className="side-tip" style={{ left: tip.x, top: tip.y }}>{tip.t}</div>}
    {np && <NewProject onClose={() => setNp(false)} />}{bell && <Bell needs={needs} onClose={() => setBell(false)} />}{cmd && <Palette onClose={() => setCmd(false)} newProject={() => setNp(true)} />}
  </>;
}
