import { useState } from "react";
import "../brand/brands.js";
import { post, stale, useGet, usePages, type ApiErr } from "../lib/api";
import { num, short, som } from "../lib/format";
import { useMe, useStore } from "../lib/store";
import { ledgerName } from "../lib/texts";
import type { Ledger, Ticket } from "../lib/types";
import { B, Chips, Fail, Field, Head, Html, Money, Notice, Plane, Sec, Wait } from "../ui/kit";
import { toast } from "../ui/layers";
import { More } from "./Telegram";

const prov = (window as unknown as { DV_PROV: (id: string) => string }).DV_PROV, SUMS = [50000, 100000, 300000, 1000000], MIN = 10000, TOPIC = "Balansni toʻldirish";
export const sgn = (n: number) => `${n > 0 ? "+" : "−"}${num(Math.abs(n))}`;

export default function Balance() {
  const me = useMe(), test = useStore((s) => s.mode) === "test", [kind, setKind] = useState<"" | "kirim" | "sarf">(""), g = usePages<Ledger>(`/panel/ledger?kind=${kind}`, (x) => String(x.id)), [sum, setSum] = useState(100000), [own, setOwn] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), tk = useGet<Ticket[]>("/panel/tickets");
  const wait = tk.data?.find((t) => t.topic === TOPIC && !t.replied_at), mon = (g.data as { month?: { n: number; cost: number } } | undefined)?.month, price = Math.max(1, me.price), v = own ? Number(own) : sum;
  const ask = async () => { if (busy) return; if (v < MIN) return setErr(`Eng kami ${som(MIN)}.`); if (v > 100_000_000) return setErr("Summani tekshiring."); setBusy(true); try { await post("/panel/tickets", { topic: TOPIC, body: `Balansni ${num(v)} soʻmga toʻldirmoqchiman.`, ref: String(v) }); stale("/panel/tickets"); toast("Soʻrov yuborildi"); } catch (e) { setErr((e as ApiErr).message); } setBusy(false); };
  const btn = (k: string) => <B k={`btn-gold btn-lg ${k}`} busy={busy} disabled={!!wait} onClick={() => void ask()}>{wait ? "Soʻrov koʻrib chiqilmoqda" : `${som(v || 0)} uchun soʻrov`}</B>;
  const day = mon ? Number(mon.cost) / 30 : 0;
  return <><Head title="Balans"><Money v={me.user.balance} c="t-hero c-hero" tag="div" /><p className="c-yet">{test ? "Test rejimida bu puldan yechilmaydi." : <><span>{num(Math.floor(me.user.balance / price))} ta kodga yetadi</span>{day >= 1 && me.user.balance > 0 && me.user.balance / day <= 365 && <span>Hozirgi sarf bilan {num(Math.floor(me.user.balance / day))} kunga yetadi</span>}</>}</p></Head>
    <Plane><div className="c-bal"><section className="c-top"><form className="panel" noValidate onSubmit={(e) => { e.preventDefault(); void ask(); }}><h2 className="t-headline">Toʻldirish</h2><div className="c-sums" role="group" aria-label="Summa, soʻm">{SUMS.map((s) => <button key={s} type="button" className="chip" aria-pressed={!own && s === sum} onClick={() => { setSum(s); setOwn(""); setErr(""); }}>{num(s)}</button>)}</div>
      <Field label="Boshqa summa" extra={v >= MIN && <span className="num">{num(Math.floor(v / price))} ta kod</span>} inputMode="numeric" placeholder={`${num(MIN)} dan boshlab`} suf="soʻm" value={own ? num(Number(own)) : ""} err={err} onChange={(e) => { setOwn(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9)); setErr(""); }} />
      {wait ? <Notice k="is-ok" ic="clock" title={`${som(Number(wait.ref) || 0)} uchun soʻrov yuborilgan`}>Toʻlov tasdiqlangach, pul balansga tushadi. Javob Yordam boʻlimida ham koʻrinadi.</Notice> : <p className="t-caption t-2">Soʻrovni MIZAN jamoasi koʻradi va toʻlov yoʻlini yozadi. Toʻlov tasdiqlangach, pul balansga tushadi.</p>}{btn("btn-block only-desk")}
      <div className="c-later"><span className="t-caption t-2">Tez orada shu yerdan toʻlaysiz</span><div className="c-vias">{["click", "payme", "alif"].map((x) => <Html key={x} c="prov" h={prov(x)} />)}</div></div></form></section>
      <section className="c-spend"><div className="section-h"><h2>Oxirgi 30 kun</h2></div>{mon ? <dl className="kv"><dt>Yuborilgan kodlar</dt><dd>{num(Number(mon.n))} ta</dd><dt>Sarflandi</dt><dd>{som(Number(mon.cost))}</dd><dt>Bitta kod narxi</dt><dd>{som(me.price)}</dd></dl> : <Wait k="list" />}<p className="t-caption t-2 c-ret">Kod yetmasa, puli oʻzi balansga qaytadi.</p></section>
      <Sec h="Tarix" c="c-hist"><Chips c="c-kinds" label="Tarix turi" v={kind} set={setKind} items={[["", "Hammasi"], ["kirim", "Kirim"], ["sarf", "Sarf"]]} />{!g.data ? (g.error ? <Fail e={g.error} retry={g.reload} title="Tarix ochilmadi" /> : <Wait />) : !g.items.length ? <p className="t-2 c-no">{kind ? "Bunday harakat yoʻq." : "Hali harakat yoʻq. Toʻldirish va sarf shu yerda yoziladi."}</p>
        : <><div className="tbl-wrap"><table className="tbl c-led"><thead><tr><th>Nima</th><th>Sana</th><th className="r">Summa, soʻm</th><th className="r">Qoldiq, soʻm</th></tr></thead><tbody>{g.items.map((x) => <tr key={x.id}><td className="c-main" data-m="m">{ledgerName(x)}</td><td className="c-dim" data-m="d">{short(x.created_at)}</td><td className={`c-num${x.amount > 0 ? " is-in" : ""}`} data-m="s">{sgn(x.amount)}</td><td className="c-num c-dim" data-m="t"><span className="c-ph">Qoldiq </span>{num(x.balance_after)}</td></tr>)}</tbody></table></div>{g.more && <More next={g.next} />}</>}</Sec>
    </div></Plane><div className="act-bar">{btn("")}</div></>;
}
