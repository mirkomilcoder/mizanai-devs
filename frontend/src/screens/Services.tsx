import { useEffect, type ReactNode } from "react";
import { useGet } from "../lib/api";
import { go, link } from "../lib/router";
import { useMe } from "../lib/store";
import type { HomeT } from "../lib/types";
import { DEV, SOON } from "../Shell";
import { Head, Ic, Plane, Sec } from "../ui/kit";

/** Faqat telefon: kompyuterda yon menyu bor */
export default function Services() {
  const me = useMe(), h = useGet<HomeT>("/panel/home").data, t = h?.stats.days.at(-1);
  useEffect(() => { const f = () => { if (innerWidth >= 768) go("/", { replace: true }); }; f(); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  const li = (to: string, ic: string, n: string, d?: string, e?: ReactNode) => <a key={to} className={`li li-go${d ? "" : " a-one"}`} {...link(to)}><Ic n={ic} /><span className="li-t"><b>{n}</b>{d && <span>{d}</span>}</span>{e && <span className="li-e">{e}</span>}</a>;
  return <><Head title="Xizmatlar" /><Plane><div className="a-sv"><Sec h="Xabarlar"><div className="list">{li("/telegram", "telegram", "Telegram", t ? (t.sent ? `Bugun ${t.sent} ta kod` : "Bugun yuborilmagan") : "Tasdiqlash kodlari", t?.bad ? <span className="st st-bad">{t.bad} xato</span> : null)}{li("/telegram/tarix", "history", "Tarix")}{li("/telegram/statistika", "chart", "Statistika")}</div></Sec>
    <Sec h="Dasturchi"><div className="list">{DEV.map(([to, n, ic]) => li(to, ic, n))}</div></Sec>{me.user.role === "admin" && <Sec h="Boshqaruv"><div className="list">{li("/admin", "shield", "Admin panel", "Foydalanuvchilar, balans, sozlamalar")}</div></Sec>}
    <Sec h="Tez orada"><div className="list a-soon">{SOON.map(([k, n, ic]) => <div key={k} className="li a-one"><Ic n={ic} /><span className="li-t"><b>{n}</b></span></div>)}</div></Sec><div className="list">{li("/yordam", "help", "Yordam", "Savollar va murojaat")}</div></div></Plane></>;
}
