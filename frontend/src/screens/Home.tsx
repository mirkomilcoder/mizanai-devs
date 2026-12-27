import { useEffect, useRef, useState } from "react";
import { CURVE, MOTION } from "../brand";
import { useGet } from "../lib/api";
import { num, phone, short, som } from "../lib/format";
import { go, link } from "../lib/router";
import { useMe, useStore } from "../lib/store";
import type { HomeT } from "../lib/types";
import { useNeeds } from "../Shell";
import { B, Curve, Fail, Money, phoneW, row, Sec, St, telChange, Wait } from "../ui/kit";
import { Gate, MessageView, useGate } from "../ui/message";
import { toast } from "../ui/layers";
import { isAbroad, niceTo } from "../lib/format";
import { doneT, Legend, ribbonDays, useSend } from "./Telegram";

export default function Home() {
  const me = useMe(), test = useStore((s) => s.mode) === "test", pid = useStore((s) => s.project), p = me.projects.find((x) => x.id === pid), s = useSend(), gate = useGate(), needs = useNeeds(), h = useGet<HomeT>("/panel/home", { every: 20000 }), [id, setId] = useState(""), told = useRef(""), fresh = !!p && !p.sent && !me.projects.some((x) => x.sent) && !h.data?.last.length;
  useEffect(() => { const m = s.sent; if (!m || told.current === m.id || !["delivered", "read", "failed"].includes(m.status)) return; told.current = m.id; toast(m.status === "failed" ? `Kod yetmadi: ${m.error_message?.toLowerCase()}` : `Kod yetdi. ${doneT(m).split(", ")[1]} ketdi.`, { bad: m.status === "failed", action: "Koʻrish", onAction: () => setId(m.id) }); }, [s.sent]);
  const err = s.bad.to || s.bad.code || s.bad.top, lim = me.limit, n = p?.keys ? 2 : 1;
  const act = () => { const f = document.getElementById("h-code"), b = document.querySelector(".hz-label b"); void s.send(() => { if (f && b && !MOTION.calm()) MOTION.sendFlight({ from: f, to: b, text: s.c, onLand() {}, ...({ into: true } as object) }); }); };
  return <><h1 className="vh">Bosh sahifa</h1><div className="stage a-stage"><section aria-labelledby="a-q"><h2 id="a-q">Tez yuborish</h2>
    <form className={`quick${err ? " is-bad" : ""}`} noValidate onSubmit={(e) => { e.preventDefault(); if (gate) return gate.to ? go(gate.to) : undefined; act(); }}><label>{!isAbroad(s.to) && <span className="control-pre">+998</span>}<input inputMode="tel" autoComplete="off" aria-label="Telefon raqami" placeholder="90 123 45 67" value={niceTo(s.to)} aria-invalid={!!s.bad.to} aria-describedby="a-qn" onChange={(e) => telChange(e, s.setTo, true)} /></label>
      <label className="a-qv" htmlFor="h-code"><span className="control-pre">Kod</span><input id="h-code" inputMode="numeric" autoComplete="off" aria-label="Kod" aria-describedby="a-qn" enterKeyHint="send" value={s.c} onChange={(e) => s.setC(e.target.value)} /></label><B k="btn-gold btn-lg" type="submit" busy={s.busy} disabled={!!gate && !gate.to}>{gate?.btn ?? "Yuborish"}</B></form>
    <div className="quick-n a-qn"><span id="a-qn" className="a-qi" aria-live="polite">{err ? <span className="a-qe">{err}</span> : <><span>Telegram kodi</span><span>{test ? "Test, bepul" : som(me.price)}</span></>}</span><a className="link" {...link("/telegram")}>Batafsil yuborish</a></div></section>
    <section className="stage-bal" aria-labelledby="a-b"><h2 id="a-b">Balans</h2><Money v={me.user.balance} c="t-hero bal-n" tag="div" /><div className="quick-n"><span>{test ? "Test rejimida bu puldan yechilmaydi." : `${num(Math.floor(me.user.balance / Math.max(1, me.price)))} ta kodga yetadi`}</span><a className="link" {...link("/balans")}>Toʻldirish</a></div></section></div>
    <div className="plane plane-horizon"><Curve c="a-hz" dep={`${lim.used}/${lim.max}`} draw={(e) => CURVE.horizon(e, { value: Math.min(lim.used, lim.max), max: Math.max(1, lim.max), stop: lim.used >= lim.max, label: lim.used >= lim.max ? "bugunga tugadi" : "bugungi kod" })} /><div className="page">
      {gate && !fresh && <div className="a-lim"><Gate g={gate} bar /></div>}
      {fresh ? <section className="a-first"><div className="a-ft"><h2>Boshlashga {4 - n} qadam qoldi</h2><p>{n === 1 ? "Kalit oling, u dasturingizni taniydi." : "Tayyor kodni nusxalab, dasturingizga qoʻying."}</p></div><Steps n={n} /><B k="btn-gold" onClick={() => go("/boshlash")}>Davom etish</B></section>
        : !h.data ? (h.error ? <Fail e={h.error} retry={h.reload} title="Xabarlar ochilmadi" /> : <Wait k="stats" />) : <>
          <div className="duo a-duo"><Sec h={test ? "7 kunlik test kodlari" : "7 kunlik kodlar"} x={<Legend />} c="a-c"><div className="a-chart" onClick={() => go("/telegram/statistika")}><Curve dep={JSON.stringify(h.data.stats.days)} draw={(e) => CURVE.ribbon(e, { days: ribbonDays(h.data!.stats.days), unit: "ta", height: phoneW() ? 190 : 248 })} /></div></Sec>
            <Sec h="Eʼtibor kerak" c="a-n">{needs.length ? <div className="list">{needs.map((x) => <button key={x.id} type="button" className="li li-go" onClick={() => go(x.to)}><span className={`st st-${x.k} a-dot`}><span className="vh">{x.k === "bad" ? "Xato" : "Diqqat"}</span></span><span className="li-t"><b>{x.t}</b><span>{x.d}</span></span></button>)}</div> : <p className="st st-ok a-calm">Hammasi joyida</p>}</Sec></div>
          <Sec h="Oxirgi xabarlar" x={<a className="link t-2" {...link("/telegram/tarix")}>Hammasi</a>}>{h.data.last.length ? <div className="tbl-wrap"><table className="tbl a-tbl"><thead><tr><th>Qabul qiluvchi</th><th>Kod</th><th>Kanal</th><th>Holat</th><th className="r">Vaqt</th></tr></thead><tbody>{h.data.last.map((m) => <tr key={m.id} {...row(() => setId(m.id))} aria-label={`${phone(m.to)}, batafsil`}><td className="c-main" data-m="m">{phone(m.to)}</td><td className="c-text" data-m="t">{m.status === "failed" ? m.error_message : m.code}</td><td className="c-dim">Telegram</td><td data-m="s"><St s={m.status} /></td><td className="c-dim r" data-m="d">{short(m.created_at)}</td></tr>)}</tbody></table></div> : <p className="t-2">{test ? "Test rejimida hali kod yuborilmagan." : "Bu loyihada hali jonli kod yuborilmagan."}</p>}</Sec></>}
    </div></div>{id && <MessageView id={id} onClose={() => setId("")} />}</>;
}
export const Steps = ({ n }: { n: number }) => <ol className="steps">{["Kalit oling", "Kodni nusxalang", "Birinchi kod"].map((t, i) => <li key={t} className={`step ${i + 1 < n ? "is-done" : i + 1 === n ? "is-on" : ""}`} aria-current={i + 1 === n ? "step" : undefined}><span>{t}</span></li>)}</ol>;
