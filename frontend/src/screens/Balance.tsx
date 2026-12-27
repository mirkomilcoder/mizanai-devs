import { useEffect, useRef, useState } from "react";
import "../brand/brands.js";
import { get, post, stale, useGet, usePages, type ApiErr } from "../lib/api";
import { num, short, som } from "../lib/format";
import { touched } from "../lib/me";
import { setQ, useRoute } from "../lib/router";
import { useMe, useStore } from "../lib/store";
import { ledgerName } from "../lib/texts";
import type { Ledger, Pay, Prov, Ticket } from "../lib/types";
import { B, Chips, Fail, Field, Head, Html, Money, Notice, Plane, Sec, Wait } from "../ui/kit";
import { toast } from "../ui/layers";
import { More } from "./Telegram";

const prov = (window as unknown as { DV_PROV: (id: string) => string }).DV_PROV, SUMS = [50000, 100000, 300000, 1000000], MIN = 10000, TOPIC = "Balansni toʻldirish";
export const sgn = (n: number) => `${n > 0 ? "+" : "−"}${num(Math.abs(n))}`;

/** Toʻlov sahifasidan qaytganda (?tolov=ID) natija kutiladi: pulni toʻlov tizimining oʻzi tasdiqlaydi. */
function useReturn() {
  const { q } = useRoute(), id = Number(q.get("tolov")) || 0, [st, setSt] = useState<"" | "wait" | "late" | "bad">("");
  useEffect(() => {
    if (!id) return;
    let on = true, n = 0, t = 0; setSt("wait");
    const end = (x: typeof st) => { setSt(x); if (x !== "late") setQ({ tolov: "" }); };
    const ask = async () => {
      const p = await get<Pay>(`/panel/payments/${id}`).catch((e: ApiErr) => (e.status === 404 ? null : undefined)); if (!on) return;
      if (p === null) return end("");
      if (p?.status === "paid") { touched(); toast(`Balansga ${som(p.amount)} tushdi`); return end(""); }
      if (p && (p.status === "cancelled" || p.status === "expired")) return end("bad");
      if (++n > 40) return end("late");
      t = window.setTimeout(ask, n < 10 ? 1500 : 5000);
    };
    void ask();
    return () => { on = false; clearTimeout(t); };
  }, [id]);
  return [st, setSt] as const;
}

export default function Balance() {
  const pays = useMe().pay, [way, setWay] = useState<Prov>(pays[0] ?? "click"), [back, setBack] = useReturn(), online = pays.length > 0, going = useRef(false);
  const me = useMe(), test = useStore((s) => s.mode) === "test", [kind, setKind] = useState<"" | "kirim" | "sarf">(""), g = usePages<Ledger>(`/panel/ledger?kind=${kind}`, (x) => String(x.id)), [sum, setSum] = useState(100000), [own, setOwn] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), tk = useGet<Ticket[]>("/panel/tickets");
  const wait = tk.data?.find((t) => t.topic === TOPIC && !t.replied_at), mon = (g.data as { month?: { n: number; cost: number } } | undefined)?.month, price = Math.max(1, me.price), v = own ? Number(own) : sum;
  const ask = async () => { if (busy) return; if (v < MIN) return setErr(`Eng kami ${som(MIN)}.`); if (v > 100_000_000) return setErr("Summani tekshiring."); setBusy(true); try { await post("/panel/tickets", { topic: TOPIC, body: `Balansni ${num(v)} soʻmga toʻldirmoqchiman.`, ref: String(v) }); stale("/panel/tickets"); toast("Soʻrov yuborildi"); } catch (e) { setErr((e as ApiErr).message); } setBusy(false); };
  const pay = async () => {
    if (busy || going.current) return; if (v < MIN) return setErr(`Eng kami ${som(MIN)}.`); if (v > 10_000_000) return setErr(`Bir martada koʻpi bilan ${som(10_000_000)}.`);
    setBusy(true); setBack(""); try { const r = await post<{ url: string }>("/panel/payments", { provider: way, amount: v }); going.current = true; location.assign(r.url); addEventListener("pageshow", () => { going.current = false; setBusy(false); }, { once: true }); } catch (e) { setErr((e as ApiErr).message); setBusy(false); }
  };
  const btn = (k: string) => online ? <B k={`btn-gold btn-lg ${k}`} busy={busy} onClick={() => void pay()}>{som(v || 0)} toʻlash</B> : <B k={`btn-gold btn-lg ${k}`} busy={busy} disabled={!!wait} onClick={() => void ask()}>{wait ? "Soʻrov koʻrib chiqilmoqda" : `${som(v || 0)} uchun soʻrov`}</B>;
  const day = mon ? Number(mon.cost) / 30 : 0;
  return <><Head title="Balans"><Money v={me.user.balance} c="t-hero c-hero" tag="div" /><p className="c-yet">{test ? "Test rejimida bu puldan yechilmaydi." : <><span>{num(Math.floor(me.user.balance / price))} ta kodga yetadi</span>{day >= 1 && me.user.balance > 0 && me.user.balance / day <= 365 && <span>Hozirgi sarf bilan {num(Math.floor(me.user.balance / day))} kunga yetadi</span>}</>}</p></Head>
    <Plane><div className="c-bal"><section className="c-top"><form className="panel" noValidate onSubmit={(e) => { e.preventDefault(); void (online ? pay() : ask()); }}><h2 className="t-headline">Toʻldirish</h2>{back === "wait" ? <Notice k="is-ok" ic="clock" title="Toʻlov tekshirilmoqda">Tasdiqlanishi bilan pul balansga oʻzi tushadi.</Notice> : back === "late" ? <Notice k="is-warn" ic="clock" title="Toʻlov hali tasdiqlanmadi">Pul yechilgan boʻlsa, balansga bir necha daqiqada tushadi. Tushmasa, Yordamga yozing.</Notice> : back === "bad" ? <Notice k="is-bad" ic="alert" title="Toʻlov oʻtmadi">Pul yechilmadi. Qayta urinib koʻring yoki boshqa usulni tanlang.</Notice> : null}<div className="c-sums" role="group" aria-label="Summa, soʻm">{SUMS.map((s) => <button key={s} type="button" className="chip" aria-pressed={!own && s === sum} onClick={() => { setSum(s); setOwn(""); setErr(""); }}>{num(s)}</button>)}</div>
      <Field label="Boshqa summa" extra={v >= MIN && <span className="num">{num(Math.floor(v / price))} ta kod</span>} inputMode="numeric" placeholder={`${num(MIN)} dan boshlab`} suf="soʻm" value={own ? num(Number(own)) : ""} err={err} onChange={(e) => { setOwn(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9)); setErr(""); }} />
      {online && <div className="field"><span className="field-l">Toʻlov usuli</span><div className="c-vias c-via" role="radiogroup" aria-label="Toʻlov usuli" style={{ gridTemplateColumns: `repeat(${Math.max(2, pays.length)},minmax(0,1fr))` }}>{pays.map((x) => <label key={x} className="radio"><input type="radio" name="usul" checked={way === x} onChange={() => setWay(x)} aria-label={x} /><Html c="prov" h={prov(x)} /></label>)}</div></div>}
      {wait ? <Notice k="is-ok" ic="clock" title={`${som(Number(wait.ref) || 0)} uchun soʻrov yuborilgan`}>Toʻlov tasdiqlangach, pul balansga tushadi. Javob Yordam boʻlimida ham koʻrinadi.</Notice> : online ? <p className="t-caption t-2">Toʻlov tasdiqlanishi bilan pul balansga oʻzi tushadi.</p> : <p className="t-caption t-2">Soʻrovni MIZAN jamoasi koʻradi va toʻlov yoʻlini yozadi. Toʻlov tasdiqlangach, pul balansga tushadi.</p>}{btn("btn-block only-desk")}{online && !wait && <button type="button" className="link t-2 c-other" onClick={() => void ask()}>Boshqa usulda toʻlash uchun soʻrov</button>}
      {!online && <div className="c-later"><span className="t-caption t-2">Tez orada shu yerdan toʻlaysiz</span><div className="c-vias">{["click", "payme", "alif"].map((x) => <Html key={x} c="prov" h={prov(x)} />)}</div></div>}</form></section>
      <section className="c-spend"><div className="section-h"><h2>Oxirgi 30 kun</h2></div>{mon ? <dl className="kv"><dt>Yuborilgan kodlar</dt><dd>{num(Number(mon.n))} ta</dd><dt>Sarflandi</dt><dd>{som(Number(mon.cost))}</dd><dt>Bitta kod narxi</dt><dd>{som(me.price)}</dd></dl> : <Wait k="list" />}<p className="t-caption t-2 c-ret">Kod yetmasa, puli oʻzi balansga qaytadi.</p></section>
      <Sec h="Tarix" c="c-hist"><Chips c="c-kinds" label="Tarix turi" v={kind} set={setKind} items={[["", "Hammasi"], ["kirim", "Kirim"], ["sarf", "Sarf"]]} />{!g.data ? (g.error ? <Fail e={g.error} retry={g.reload} title="Tarix ochilmadi" /> : <Wait />) : !g.items.length ? <p className="t-2 c-no">{kind ? "Bunday harakat yoʻq." : "Hali harakat yoʻq. Toʻldirish va sarf shu yerda yoziladi."}</p>
        : <><div className="tbl-wrap"><table className="tbl c-led"><thead><tr><th>Nima</th><th>Sana</th><th className="r">Summa, soʻm</th><th className="r">Qoldiq, soʻm</th></tr></thead><tbody>{g.items.map((x) => <tr key={x.id}><td className="c-main" data-m="m">{ledgerName(x)}</td><td className="c-dim" data-m="d">{short(x.created_at)}</td><td className={`c-num${x.amount > 0 ? " is-in" : ""}`} data-m="s">{sgn(x.amount)}</td><td className="c-num c-dim" data-m="t"><span className="c-ph">Qoldiq </span>{num(x.balance_after)}</td></tr>)}</tbody></table></div>{g.more && <More next={g.next} />}</>}</Sec>
    </div></Plane><div className="act-bar">{btn("")}</div></>;
}
