import { useState } from "react";
import { post, stale, useGet, type ApiErr } from "../lib/api";
import { som, when } from "../lib/format";
import { link, useRoute } from "../lib/router";
import { useMe } from "../lib/store";
import type { Ticket } from "../lib/types";
import { Area, B, Chips, Empty, Field, Head, Ic, Plane, Search, Sec } from "../ui/kit";
import { toast } from "../ui/layers";

const TOPICS = ["Kod yetmadi", "Toʻlov va balans", "Limitni oshirish", "API yoki webhook", "Taklif", "Boshqa"];
const norm = (t: string) => t.toLowerCase().replace(/[ʻʼ‘’'`]/g, "");
export default function Help() {
  const me = useMe(), { q } = useRoute(), [s, setS] = useState(""), [topic, setTopic] = useState(q.get("mavzu") === "limit" ? TOPICS[2] : TOPICS[0]), [body, setBody] = useState(""), [ref, setRef] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), tk = useGet<Ticket[]>("/panel/tickets", { every: 30000 }).data ?? [];
  const FAQ: [string, React.ReactNode, string][] = [
    ["Kod nega yetmadi?", <>Eng koʻp sabab: raqamda Telegram yoʻq yoki odam internetda emas. Aniq sababi <a className="link" {...link("/telegram/tarix?status=xato")}>Tarixda</a> yoziladi. Yetmagan kod uchun pul qaytadi.</>, "sabab telegram xato pul qaytarish"],
    ["Bitta kod qancha turadi?", <>{som(me.price)}. Yetmasa, pul oʻzi balansga qaytadi. Test rejimi bepul.</>, "narx pul tolov"],
    ["Kod qaysi nomdan boradi?", "Telegramning rasmiy “Verification Codes” hisobidan. Xabar koʻrinishini Telegram belgilaydi, matnni oʻzgartirib boʻlmaydi.", "yuboruvchi matn shablon nom"],
    ["Balansni qanday toʻldiraman?", <><a className="link" {...link("/balans")}>Balans</a> sahifasida summani tanlaysiz, kartaga aynan shu summani oʻtkazasiz va chek rasmini yuborasiz. Admin tasdiqlagach, pul tushadi. Click, Payme va Alif tez orada qoʻshiladi.</>, "click payme alif pul"],
    ["Jonli kalit nega ishlamayapti?", <>Hisob tasdiqlangan va balansda pul boʻlishi kerak. Holatni <a className="link" {...link("/profil?b=tasdiq")}>Profilda</a> koʻring. Aniq sabab har doim javobning error maydonida keladi.</>, "not_verified balance_low tasdiqlash"],
    ["Kalitimni yoʻqotdim, nima qilaman?", <>Kalitni qayta koʻrsatib boʻlmaydi. <a className="link" {...link("/kalitlar")}>API kalitlar</a> sahifasida yangisini yarating, serverga qoʻying, keyin eskisini oʻchiring.</>, "api key"],
    ["Kuniga nechta kod yubora olaman?", `Oddiy hisob kuniga ${me.levels[0].day} ta, tasdiqlangan hisob ${me.levels[1].day} ta. Oddiy hisobga telefon raqami kifoya. Hammasi Profilda, Limit boʻlimida.`, "limit soatlik oylik tasdiqlash"],
    ["Qurilmam xavfli deb topildi, nima qilaman?", "Shu qurilmadan qoidabuzarlik koʻrilgan yoki juda koʻp hisob ochilgan. Adminga yozing va ekrandagi qurilma kodini ayting, tekshirib ochib beradi.", "bloklangan qurilma device"],
    ["Kunlik limit nima uchun?", "Kalitingiz oʻgʻirlansa, balansingiz bir kechada tugab qolmasin. Koʻproq kerak boʻlsa, pastdagi shakldan “Limitni oshirish” ni tanlab yozing.", "limit oshirish"],
    ["Bitta odamga ketma-ket necha marta kod yuborsa boʻladi?", "Bir daqiqada 2 ta, bir soatda 10 ta. Bu odamni bezovta qilishdan va firibgarlikdan saqlaydi.", "recipient_limit qayta"],
    ["Chet eldan kirsa boʻladimi?", "Yoʻq, sayt va panel faqat Oʻzbekistondan ochiladi, VPN bilan ham ochilmaydi. Serveringiz chet elda tursa ham API ishlayveradi.", "vpn davlat bloklangan"],
    ["Chet el raqamiga yuborsa boʻladimi?", "Ha. Telegram kodi istalgan davlat raqamiga ketadi, faqat raqamni + va davlat kodi bilan yozing, masalan +7 999 123 45 67. Narxi bir xil.", "chet el davlat xalqaro rossiya qozogʻiston"],
    ["Test rejimi nima?", "Hammasi jonlidek ishlaydi, lekin kod haqiqatda ketmaydi va pul yechilmaydi. +998 90 000 00 01 raqami doim xato qaytaradi, xatoni sinash uchun.", "sinov"],
  ];
  const nq = norm(s.trim()), list = FAQ.filter(([t, a, k]) => !nq || nq.split(/\s+/).every((w) => norm(`${t} ${typeof a === "string" ? a : ""} ${k}`).includes(w)));
  const send = async () => { if (busy) return; if (body.trim().length < 10) return setErr("Nima boʻlganini batafsilroq yozing."); setBusy(true); try { await post("/panel/tickets", { topic, body: body.trim(), ref: ref.trim() }); stale("/panel/tickets"); setBody(""); setRef(""); toast("Murojaatingiz yuborildi"); } catch (e) { setErr((e as ApiErr).message); } setBusy(false); };
  return <><Head title="Yordam" p="Savollarga javob va murojaat." back={<a className="back only-phone" {...link("/profil")}>Profil</a>} /><Plane><div className="e-help"><section className="e-faq"><div className="section-h"><h2>Koʻp soʻraladigan savollar</h2></div><div className="e-search"><Search v={s} set={setS} ph="Savolingizni yozing, masalan: limit" label="Savollardan qidirish" /></div>
    <div className="e-list">{list.length ? list.map(([t, a], i) => <details key={t} className="e-q" open={(!!nq && i === 0) || undefined}><summary><span>{t}</span><Ic n="chev-d" c="ic-sm e-chev" /></summary><div className="e-a"><p>{a}</p></div></details>) : <div className="e-none"><b>“{s}” boʻyicha javob topilmadi</b><p>Boshqa soʻz bilan qidiring yoki shakl orqali yozing.</p></div>}</div></section>
    <aside className="e-side"><section className="panel e-report" id="muammo"><h2 className="t-headline">Murojaat yuborish</h2><form className="stack stack-6" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}><div className="field"><span className="field-l">Mavzu</span><Chips c="wrap" label="Mavzu" v={topic} set={setTopic} items={TOPICS.map((t) => [t, t])} /></div><Area label="Nima boʻldi" value={body} err={err} max={3000} rows={5} ph={topic === TOPICS[2] ? "Kuniga nechta kod kerak va nima uchun?" : "Qachon, qaysi raqam, nima kutgan edingiz?"} onChange={(v) => { setBody(v); setErr(""); }} /><Field label="Xabar yoki soʻrov ID si" extra={<span className="t-3">ixtiyoriy</span>} value={ref} maxLength={60} placeholder="tg_…" onChange={(e) => setRef(e.target.value)} /><B k="btn-gold" type="submit" busy={busy}>Yuborish</B></form></section></aside></div>
    <Sec h="Murojaatlaringiz" c="e-mine">{tk.length ? <div className="e-list">{tk.map((t) => <details key={t.id} className="e-q" open={(!!t.replied_at && t === tk[0]) || undefined}><summary><span className="grow">{t.topic}<small className="e-when">{when(t.created_at)}</small></span><span className={`st ${t.replied_at ? "st-ok" : "st-wait"}`}>{t.replied_at ? "Javob keldi" : "Koʻrilmoqda"}</span></summary><div className="e-a"><p>{t.body}</p>{t.reply && <div className="e-reply"><b>MIZAN jamoasi</b><p>{t.reply}</p></div>}</div></details>)}</div> : <Empty title="Murojaat yoʻq" text="Yuborgan murojaatlaringiz va javoblar shu yerda turadi." />}</Sec></Plane></>;
}
