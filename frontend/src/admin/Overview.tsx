import { useState } from "react";
import { CURVE } from "../brand";
import { useGet } from "../lib/api";
import { date, initials, num, pct, phone, som } from "../lib/format";
import { go, link } from "../lib/router";
import { ADM } from "../Shell";
import { ribbonDays, Legend } from "../screens/Telegram";
import { Curve, Fail, Head, Ic, Notice, phoneW, Plane, Sec, Seg, Wait } from "../ui/kit";
import type { Ov } from "./types";

export default function Overview() {
  const { data: d, error, reload } = useGet<Ov>("/admin/overview", { every: 30000 }), [n, setN] = useState(7);
  if (!d) return <><Head title="Admin panel" /><Plane>{error ? <Fail e={error} retry={reload} /> : <Wait k="stats" />}</Plane></>;
  const days = d.days.slice(-n), t = d.days[d.days.length - 1], sum = (k: "sent" | "ok" | "bad" | "income" | "cost_usd") => days.reduce((a, x) => a + Number(x[k]), 0);
  const todo = [d.asks && { t: `${d.asks} ta toʻlov cheki tekshirishni kutmoqda`, to: "/admin/tolovlar", ic: "receipt" }, d.pending && { t: `${d.pending} ta hisob tasdiqlash kutmoqda`, to: "/admin/foydalanuvchilar?f=kutmoqda", ic: "shield" }, d.tickets && { t: `${d.tickets} ta murojaat javobsiz`, to: "/admin/murojaatlar", ic: "help" }].filter(Boolean) as { t: string; to: string; ic: string }[];
  return <><Head title="Umumiy" p={`${date(new Date())} holati`} /><Plane>
    {!d.telegram_ready ? <Notice k="is-warn notice-bar" ic="alert" title="Telegram ulanmagan">Serverga TELEGRAM_GATEWAY_TOKEN qoʻyilmaguncha jonli kod ketmaydi. Test rejimi ishlayapti.</Notice> : d.telegram_error ? <Notice k="is-bad notice-bar" ic="alert" title="Telegram xato qaytaryapti">{d.telegram_error}</Notice> : null}
    {d.sms_error && <Notice k="is-bad notice-bar" ic="alert" title="Tasdiqlash SMS ketmayapti">DevSMS javobi: {d.sms_error}</Notice>}
    {d.backup_error && <Notice k="is-bad notice-bar" ic="alert" title={d.backup_error}>Diskda joy borligini va server loglarini tekshiring.</Notice>}
    <dl className="ad-nums"><div><dt>Bugun yuborildi</dt><dd>{num(t.sent)}</dd><small>{t.bad ? `${num(t.bad)} tasi yetmadi` : t.sent ? "Yetmagani yoʻq" : "Hali yoʻq"}</small></div><div><dt>Bugungi tushum</dt><dd>{num(t.income)}<span className="unit">soʻm</span></dd><small>{d.pay.length || d.topups ? `Toʻldirildi ${som(d.topups)}` : `Telegramga ${t.cost_usd.toFixed(2)} $`}</small></div>
      <div><dt>Foydalanuvchilar</dt><dd>{num(d.users)}</dd><small>{d.new_users ? `Bu hafta +${num(d.new_users)}` : "Bu hafta yangi yoʻq"}</small></div><div><dt>Hisoblardagi pul</dt><dd>{num(d.balances)}<span className="unit">soʻm</span></dd><small>{d.telegram_balance != null ? `Telegram balansi ${Number(d.telegram_balance).toFixed(2)}\u00a0$` : "Hamma foydalanuvchida"}</small></div></dl>
    <div className="duo a-duo"><Sec h="Yuborilgan kodlar" x={<div className="row"><span className="only-desk"><Legend /></span><Seg label="Davr" v={n} set={setN} items={[[7, "7 kun"], [30, "30 kun"]]} /></div>}><Curve dep={JSON.stringify(days)} draw={(e) => CURVE.ribbon(e, { days: ribbonDays(days), unit: "ta", height: phoneW() ? 190 : 260 })} />
      <p className="t-2 ad-sum">{num(sum("sent"))} ta kod, {pct(sum("ok"), sum("ok") + sum("bad"))} yetdi. Tushum {som(sum("income"))}, Telegram xarajati {sum("cost_usd").toFixed(2)}&nbsp;$.{d.sms_balance && ` DevSMS balansi ${som(Math.floor(Number(d.sms_balance)))}.`}</p></Sec>
      <div><Sec h="Ish kutmoqda">{todo.length ? <div className="list">{todo.map((x) => <a key={x.to} className="li li-go" {...link(x.to)}><Ic n={x.ic} /><span className="li-t"><b>{x.t}</b></span></a>)}</div> : <p className="st st-ok a-calm">Hammasi koʻrilgan</p>}{d.queue > 0 && <p className="t-2 ad-q">Navbatda {num(d.queue)} ta kod</p>}</Sec>
        <Sec h="Eng faollar, 30 kun">{d.top.length ? <div className="list">{d.top.map((u) => <button key={u.id} type="button" className="li li-go" onClick={() => go(`/admin/foydalanuvchilar?id=${u.id}`)}><span className="mono-av mono-av-sm is-round">{initials(u.name, u.surname)}</span><span className="li-t"><b>{u.name} {u.surname}</b><span>{phone(u.phone)}</span></span><span className="li-e num">{num(u.n)} ta</span></button>)}</div> : <p className="t-2">Hali jonli kod yuborilmagan.</p>}</Sec></div></div>
    <section className="only-phone"><div className="list">{ADM.slice(2).map(([to, l, ic]) => <a key={to} className="li li-go a-one" {...link(to)}><Ic n={ic} /><span className="li-t"><b>{l}</b></span></a>)}</div></section>
  </Plane></>;
}
