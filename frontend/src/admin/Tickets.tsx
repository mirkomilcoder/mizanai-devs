import { useState } from "react";
import { post, stale, useGet, type ApiErr } from "../lib/api";
import { phone, som, when } from "../lib/format";
import { go, setQ, useRoute } from "../lib/router";
import { Area, B, Chips, CloseBtn, Drawer, Empty, Fail, Head, Plane, Wait } from "../ui/kit";
import { toast } from "../ui/layers";
import { Files } from "./FileView";
import type { ATicket } from "./types";

const PAY = "Balansni toʻldirish";
function One({ t, onClose }: { t: ATicket; onClose: () => void }) {
  const [v, setV] = useState(t.reply), [e, setE] = useState(""), [busy, setBusy] = useState(false), sum = Number(t.ref) || 0;
  const send = async () => { if (busy) return; if (v.trim().length < 2) return setE("Javob yozing."); setBusy(true); try { await post(`/admin/tickets/${t.id}`, { reply: v.trim() }); stale("/admin/tickets"); stale("/admin/overview"); onClose(); toast("Javob yuborildi"); } catch (x) { setE((x as ApiErr).message); setBusy(false); } };
  return <Drawer title={t.topic} sub={`${t.name} ${t.surname}, ${when(t.created_at)}`} onClose={onClose} foot={<><CloseBtn /><B k="btn-gold grow" busy={busy} onClick={() => void send()}>{t.replied_at ? "Javobni yangilash" : "Javob berish"}</B></>}>
    <div className="stack stack-3"><p className="ad-note">{t.body}</p>{t.ref && t.topic !== PAY && <p className="t-caption t-2">ID: <span className="t-code">{t.ref}</span></p>}</div>
    <Files l={t.files} />
    <div className="list ad-list"><button type="button" className="li li-go" onClick={() => go(`/admin/foydalanuvchilar?id=${t.user_id}${t.topic === PAY && sum ? `&sum=${sum}` : ""}`)}><span className="li-t"><b>{t.topic === PAY && sum ? `Balansga ${som(sum)} qoʻshish` : `${t.name} ${t.surname}`}</b><span>{phone(t.phone)}, hisobini ochish</span></span></button></div>
    <Area label="Javobingiz" rows={6} max={3000} value={v} err={e} ph={t.topic === PAY ? "Masalan: toʻlovni karta raqamiga oʻtkazing, keyin chekni shu yerga yozing." : "Foydalanuvchi Yordam sahifasida koʻradi."} onChange={(x) => { setV(x); setE(""); }} /></Drawer>;
}
export default function Tickets() {
  const { q } = useRoute(), done = q.get("f") === "javob", { data: d, error, reload } = useGet<ATicket[]>(`/admin/tickets?open=${!done}`, { every: 20000 }), [id, setId] = useState(0), one = d?.find((t) => t.id === id);
  return <><Head title="Murojaatlar" p="Savollar va balans toʻldirish soʻrovlari." /><Plane><div className="toolbar"><Chips label="Holat" v={done ? "javob" : ""} set={(v) => setQ({ f: v })} items={[["", "Javobsiz"], ["javob", "Javob berilgan"]]} /></div>
    {!d ? (error ? <Fail e={error} retry={reload} title="Murojaatlar ochilmadi" /> : <Wait k="list" />) : !d.length ? <Empty title={done ? "Hali javob berilmagan" : "Hammasiga javob berilgan"} text="Yangi murojaat kelsa, shu yerda koʻrinadi." />
      : <div className="list ad-tk">{d.map((t) => <button key={t.id} type="button" className="li li-go" onClick={() => setId(t.id)}><span className="li-t"><b>{t.topic}{t.topic === PAY && Number(t.ref) ? `: ${som(Number(t.ref))}` : ""}</b><span className="ad-two">{t.body}</span></span><span className="li-e ad-tkw"><span>{t.name} {t.surname}</span><small>{when(t.created_at)}</small></span></button>)}</div>}
  </Plane>{one && <One key={one.id} t={one} onClose={() => setId(0)} />}</>;
}
