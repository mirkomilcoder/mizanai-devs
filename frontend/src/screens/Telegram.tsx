import { useMemo, useRef, useState } from "react";
import { CURVE, MOTION } from "../brand";
import { post, useGet, usePages, type ApiErr } from "../lib/api";
import { date, dayOf, isAbroad, newCode, num, pct, phone, secs, short, som, recipient, toErr, uid, wday } from "../lib/format";
import { touched } from "../lib/me";
import { go, link, setQ, useRoute } from "../lib/router";
import { useMe, useStore } from "../lib/store";
import { TIP } from "../lib/texts";
import type { Msg, Stats } from "../lib/types";
import { TG } from "../Shell";
import { Code, code } from "../ui/code";
import { B, Chips, Curve, Empty, Fail, Field, Head, Ic, phoneW, Plane, row, Search, Seg, St, TelTo, Wait } from "../ui/kit";
import { Bubble, final, Gate, MessageView, Phone, tickOf, useGate, useTrack } from "../ui/message";

const Tabs = ({ at }: { at: string }) => <nav className="tabs only-nosub b-tabs" aria-label="Telegram">{TG.map(([to, n]) => <a key={to} className="tab" {...link(to)} aria-current={to === at ? "page" : undefined}>{n}</a>)}</nav>;
export const codeErr = (c: string) => (!c ? "Kodni yozing." : c.length < 4 ? "Kod 4 tadan 8 tagacha raqam boʻlsin." : "");
export const doneT = (m: Msg) => (m.status === "failed" ? (m.error_message ?? "Yetmadi") : m.delivered_at ? `${m.status === "read" ? "Oʻqildi" : "Yetdi"}, ${secs(m.created_at, m.delivered_at)} soniya` : m.status === "sent" ? "Telegram qabul qildi" : "Yuborilmoqda");
const TTL: [number, string][] = [[60, "1 daqiqa"], [300, "5 daqiqa"], [600, "10 daqiqa"], [3600, "1 soat"]];

/** Bitta kod yuborish: raqam, kod, qayta bosishga chidamli kalit. Bosh sahifa va Yuborish ekrani ishlatadi. */
export function useSend(to0 = "") {
  const [to, setTo] = useState(recipient(to0)), [c, setC] = useState(newCode), [ttl, setTtl] = useState(300), [bad, setBad] = useState<{ to?: string; code?: string; top?: string }>({}), [busy, setBusy] = useState(false), [sent, setSent] = useState<Msg | null>(null);
  const key = useRef(uid());
  useTrack(sent, setSent);
  const edit = <T,>(f: (v: T) => void, k: "to" | "code") => (v: T) => { f(v); key.current = uid(); setBad((b) => ({ ...b, [k]: "", top: "" })); };
  const send = async (fly?: (m: Msg) => void) => {
    if (busy) return; const b = { to: toErr(to), code: codeErr(c) };
    if (b.to || b.code) return setBad(b);
    setBusy(true); setBad({});
    try { const m = await post<Msg>("/panel/messages", { to, code: c, ttl }, { "Idempotency-Key": key.current }); key.current = uid(); fly?.(m); setSent(m); setC(newCode()); touched(); } catch (x) {
      const e = x as ApiErr; setBad(e.field === "to" ? { to: e.message } : e.field === "code" ? { code: e.message } : { top: e.message }); if (e.code === "balance_low" || e.code === "limit_reached") touched();
    } finally { setBusy(false); }
  };
  return { to, setTo: edit(setTo, "to"), c, setC: edit((v: string) => setC(v.replace(/\D/g, "").slice(0, 8)), "code"), ttl, setTtl, bad, busy, sent, send };
}

export function Send() {
  const { q } = useRoute(), me = useMe(), test = useStore((s) => s.mode) === "test", s = useSend(q.get("to") ?? ""), gate = useGate(), [show, setShow] = useState(false), [id, setId] = useState(""), inp = useRef<HTMLDivElement>(null), th = useRef<HTMLDivElement>(null);
  const last = useGet<{ items: Msg[] }>("/panel/messages?status=&q=").data?.items.slice(0, 5) ?? [];
  const cd = useMemo(() => code("/telegram/send", { to: isAbroad(s.to) && !toErr(s.to) ? s.to : s.to.length === 9 ? `+998${s.to}` : "+998901234567", code: s.c || "482913", ...(s.ttl === 300 ? {} : { ttl: s.ttl }) }), [s.to, s.c, s.ttl]);
  const go1 = () => s.send(() => { const f = inp.current?.querySelector("input"); if (f && th.current && !phoneW()) MOTION.sendFlight({ from: f, to: th.current, text: s.c, onLand() {} }); });
  const price = <div className="b-price"><b>{test ? "Bepul" : som(me.price)}</b><span>{test ? "Test rejimi" : `Balansda ${som(me.user.balance)}`}</span></div>;
  const btn = (k: string) => gate ? <B k={`btn-gold ${k}`} disabled={!gate.to} onClick={() => go(gate.to!)}>{gate.btn ?? "Hali yoqilmagan"}</B> : <B k={`btn-gold ${k}`} type="submit" busy={s.busy} attr={{ form: "tg-send" }}>Kod yuborish</B>;
  return <><Head title="Telegram" p="Tasdiqlash kodi raqam egasining Telegramiga tushadi." ><Tabs at="/telegram" /></Head><Plane><div className="b-send">
    <form className="b-form" id="tg-send" noValidate onSubmit={(e) => { e.preventDefault(); if (!gate) void go1(); }}>{gate && <Gate g={gate} />}
      <div className="panel b-panel"><div className="b-fields"><TelTo label="Kimga" v={s.to} set={s.setTo} err={s.bad.to} /><div className="form" ref={inp}>
        <Field label="Kod" inputMode="numeric" value={s.c} err={s.bad.code} hint="4 tadan 8 tagacha raqam" onChange={(e) => s.setC(e.target.value)} tail={<button type="button" className="btn btn-quiet btn-sm" onClick={() => s.setC(newCode())}>Yangi kod</button>} />
        <div className="field"><span className="field-l">Amal qilish vaqti</span><Seg c="seg-block" label="Amal qilish vaqti" v={s.ttl} set={s.setTtl} items={TTL} /></div></div></div>
        {s.bad.top && <div className="b-err" role="alert">{s.bad.top}</div>}<div className="panel-f">{price}{btn("only-desk")}</div></div>
      {last.length > 0 && <div className="b-lastw"><div className="section-h"><h2>Oxirgi yuborilganlar</h2><a className="link t-2" {...link("/telegram/tarix")}>Hammasi</a></div><div className="list">{last.map((m) => <button key={m.id} type="button" className="li li-go" onClick={() => setId(m.id)}><span className="li-t"><b className="num">{phone(m.to)}</b><span>{short(m.created_at)}</span></span><span className="li-e"><St s={m.status} /></span></button>)}</div></div>}</form>
    <div className="b-phone"><Phone><div ref={th} className="b-thread" aria-live="polite">{s.sent && <><span className="b-day">Bugun</span><Bubble code={s.sent.code} at={s.sent.created_at} tick={tickOf(s.sent)} /><div className="b-stat"><span className={`st ${final(s.sent.status) ? (s.sent.status === "failed" ? "st-bad" : "st-ok") : "st-wait"}`}>{doneT(s.sent)}</span></div></>}
      <Bubble code={s.c || <span className="t-3">Kod</span>} at={new Date()} draft /><div className="b-stat"><span className="st">Qoralama</span></div></div></Phone></div>
    <div className="b-code only-desk"><Code c={cd} /></div>
    {show ? <Code c={cd} /> : <button type="button" className="btn only-phone b-codeb" onClick={() => setShow(true)}><Ic n="code" />Kodni koʻrish</button>}
  </div></Plane><div className="act-bar">{price}{btn("")}</div>{id && <MessageView id={id} onClose={() => setId("")} />}</>;
}

type Fil = "" | "yetdi" | "kutilmoqda" | "xato";
export function History() {
  const { q } = useRoute(), st = (q.get("status") ?? "") as Fil, s = q.get("q") ?? "", id = q.get("id") ?? "", [poll, setPoll] = useState(0), g = usePages<Msg>(`/panel/messages?status=${st}&q=${encodeURIComponent(s)}`, (m) => m.id, { every: poll });
  const wait = g.items.some((m) => !final(m.status)), want = wait ? 3000 : 15000; if (poll !== want) queueMicrotask(() => setPoll(want));
  const blank = g.data && !g.items.length && !st && !s;
  return <><Head title="Telegram tarixi" act={!blank && <B k="btn-gold only-desk" onClick={() => go("/telegram")}><Ic n="plus" />Yangi kod</B>}><Tabs at="/telegram/tarix" /></Head><Plane>
    {!blank && <div className="toolbar b-tool"><Search v={s} set={(v) => setQ({ q: v })} ph="Raqam yoki ID" label="Tarixdan qidirish" /><Chips label="Holat" v={st} set={(v) => setQ({ status: v })} items={[["", "Hammasi"], ["yetdi", "Yetdi"], ["kutilmoqda", "Yoʻlda"], ["xato", "Yetmadi"]]} /></div>}
    {!g.data ? (g.error ? <Fail e={g.error} retry={g.reload} title="Tarix ochilmadi" /> : <Wait />) : blank ? <Empty title="Hali kod yuborilmagan" text="Birinchi kodni oʻzingizga yuborib koʻring."><B k="btn-gold" onClick={() => go("/telegram")}>Kod yuborish</B></Empty>
      : !g.items.length ? <div className="empty b-none"><h3>Bunday xabar topilmadi</h3><p>Raqamni yoki holatni oʻzgartirib koʻring.</p><B onClick={() => setQ({ q: "", status: "" })}>Filtrni tozalash</B></div>
        : <><div className="tbl-wrap"><table className="tbl b-tbl"><thead><tr><th>Qabul qiluvchi</th><th>Kod</th><th>Qayerdan</th><th>Holat</th><th className="r">Narx</th><th className="r">Vaqt</th></tr></thead><tbody>{g.items.map((m) => <tr key={m.id} {...row(() => setQ({ id: m.id }))} aria-selected={m.id === id} aria-label={`${phone(m.to)}, batafsil`}>
          <td className="c-main" data-m="m">{phone(m.to)}</td><td className="c-text" data-m="t">{m.status === "failed" ? m.error_message : m.code}</td><td className="c-dim">{m.source === "api" ? "API" : "Panel"}</td><td data-m="s"><St s={m.status} /></td><td className="c-num c-dim">{m.mode === "test" ? "Test" : som(m.price)}</td><td className="c-dim r" data-m="d">{short(m.created_at)}</td></tr>)}</tbody></table></div>
          {g.more && <More next={g.next} />}</>}
  </Plane>{id && <MessageView id={id} onClose={() => setQ({ id: "" })} />}</>;
}
export const More = ({ next }: { next: () => Promise<void> }) => <div className="more"><B onClick={next}>Yana koʻrsatish</B></div>;

export const ribbonDays = (d: { day: string; sent: number; ok: number }[]) => d.map((x, i) => { const at = dayOf(x.day), now = i === d.length - 1; return { l: now ? "Bugun" : d.length > 10 ? String(at.getDate()) : wday(at), t: now ? "Bugun" : date(at), sent: x.sent, ok: x.ok }; });
export const Legend = () => <div className="legend"><span style={{ "--sc": "var(--c-ti-hi)" } as never}>Yuborildi</span><span style={{ "--sc": "var(--c-ti)" } as never}>Yetdi</span></div>;

export function Statistics() {
  const [n, setN] = useState(7), test = useStore((s) => s.mode) === "test", { data: d, error, reload } = useGet<Stats>(`/panel/stats?days=${n}`);
  const seg = <Seg label="Davr" v={n} set={setN} items={[[7, "7 kun"], [30, "30 kun"], [90, "90 kun"]]} />;
  const sum = (k: "sent" | "ok" | "bad" | "read" | "cost") => d?.days.reduce((a, x) => a + Number(x[k]), 0) ?? 0, sent = sum("sent"), ok = sum("ok"), bad = sum("bad"), rd = sum("read"), cost = sum("cost");
  return <><Head title="Telegram statistikasi"><Tabs at="/telegram/statistika" /></Head><Plane>{!d ? (error ? <Fail e={error} retry={reload} title="Statistika ochilmadi" /> : <Wait k="stats" />)
    : !sent ? <><div className="b-big"><div />{seg}</div><Empty title="Bu davrda kod yuborilmagan" text="Birinchi kod ketishi bilan yetish foizi va sarf shu yerda koʻrinadi."><B k="btn-gold" onClick={() => go("/telegram")}>Kod yuborish</B></Empty></> : <>
      <div className="b-big"><div className="b-bign"><span className="t-hero">{pct(ok, ok + bad)}</span><p>{num(sent)} ta koddan {num(ok)} tasi yetdi{sent - ok - bad > 0 ? `, ${num(sent - ok - bad)} tasi yoʻlda` : ""}.{rd ? ` Yetganlarning ${pct(rd, ok)} qismi oʻqilgan.` : ""}{d.speed != null ? ` Odatda ${String(d.speed).replace(".", ",")} soniyada yetadi.` : ""}</p></div>{seg}</div>
      <div className="b-sg"><div className="b-col"><section className="b-g1"><div className="section-h"><h2>Kunlar boʻyicha</h2><Legend /></div><Curve dep={JSON.stringify(d.days)} draw={(e) => CURVE.ribbon(e, { days: ribbonDays(d.days), unit: "ta", height: phoneW() ? 190 : 280 })} /></section>
        {!test && <section className="b-g4"><div className="section-h"><h2>Sarf</h2><span className="t-figure-m">{som(cost)}</span></div><Curve dep={JSON.stringify(d.days)} draw={(e) => CURVE.line(e, { points: ribbonDays(d.days).map((x, i) => ({ l: x.l, t: x.t, v: Number(d.days[i].cost) })), unit: "soʻm", height: phoneW() ? 180 : 210 })} /></section>}</div>
        <div className="b-col b-colr"><section className="b-g3"><div className="section-h"><h2>Nega yetmadi</h2>{bad > 0 && <span className="t-2 num">{num(bad)} ta</span>}</div>{d.errors.length ? <div className="list">{d.errors.map((e) => <button key={e.error} type="button" className="li li-go" onClick={() => go("/telegram/tarix?status=xato")}><span className="li-t"><b>{e.text}</b><span>{TIP[e.error]}</span></span><span className="li-e num">{num(e.n)} ta</span></button>)}</div> : <p className="st st-ok">Bu davrda hammasi yetdi</p>}</section></div></div></>}</Plane></>;
}
