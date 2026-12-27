import { useState } from "react";
import { post, put, stale, useGet, type ApiErr } from "../lib/api";
import { phone, short, when } from "../lib/format";
import type { Delivery } from "../lib/types";
import { Json } from "../ui/code";
import { B, CloseBtn, CopyBtn, Chips, Dialog, Drawer, Empty, Fail, Field, Head, Ic, Plane, row, Sec, Wait } from "../ui/kit";
import { confirm, toast } from "../ui/layers";
import { link } from "../lib/router";

type Hook = { url: string; secret: string; items: Delivery[] };
const EV: Record<string, string> = { "message.delivered": "Kod yetdi", "message.read": "Kod oʻqildi", "message.failed": "Kod yetmadi" };
const res = (d: Delivery) => (d.status === "ok" ? "Qabul qildi" : d.status === "pending" ? (d.attempts ? "Qayta uriniladi" : "Navbatda") : d.http_status ? `${d.http_status} xato` : "Javob yoʻq");
const cls = (d: Delivery) => (d.status === "ok" ? "st-ok" : d.status === "pending" ? "st-wait" : "st-bad");
const to = (d: Delivery) => (typeof d.payload.to === "string" ? phone(d.payload.to) : "Sinov");

function Edit({ url, onClose }: { url: string; onClose: () => void }) {
  const [v, setV] = useState(url), [e, setE] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { if (busy) return; if (!/^https:\/\/.+\..+/.test(v.trim())) return setE("Manzil https:// bilan boshlanishi kerak."); setBusy(true); try { await put("/panel/webhook", { url: v.trim() }); stale("/panel/webhook"); onClose(); toast("Manzil saqlandi"); } catch (x) { setE((x as ApiErr).message); setBusy(false); } };
  return <Dialog label="Webhook manzili" onClose={onClose} focus="input"><h2>{url ? "Manzilni oʻzgartirish" : "Manzil qoʻshish"}</h2><p>Kod yetsa yoki yetmasa, shu manzilga POST soʻrov yuboramiz.</p><form className="stack np-form" noValidate onSubmit={(x) => { x.preventDefault(); void save(); }}><Field label="Serveringiz manzili" type="url" inputMode="url" placeholder="https://saytingiz.uz/api/mizan" value={v} err={e} onChange={(x) => { setV(x.target.value); setE(""); }} /><div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold" type="submit" busy={busy}>Saqlash</B></div></form></Dialog>;
}

export default function Webhook() {
  const [poll, setPoll] = useState(15000), g = useGet<Hook>("/panel/webhook", { every: poll }), d = g.data, [edit, setEdit] = useState(false), [show, setShow] = useState(false), [id, setId] = useState(""), [f, setF] = useState<"" | "xato">("");
  const want = d?.items.some((x) => x.status === "pending") ? 3000 : 15000; if (want !== poll) queueMicrotask(() => setPoll(want));
  const bad = d?.items.filter((x) => x.status === "failed") ?? [], list = f ? bad : (d?.items ?? []), one = d?.items.find((x) => x.id === id);
  const test = async () => { const r = await post<{ ok: boolean; http_status: number | null; error: string; ms: number }>("/panel/webhook/test"); await g.reload(); toast(r.ok ? `Serveringiz qabul qildi, ${Math.round(r.ms)} ms` : `Serveringiz qabul qilmadi: ${r.error || r.http_status}`, { bad: !r.ok }); };
  const rotate = async () => { if (!(await confirm({ title: "Imzo kalitini almashtirasizmi?", text: "Eski kalit darhol ishlamay qoladi. Yangisini serveringizga qoʻyguningizcha imzo mos kelmaydi.", ok: "Almashtirish", cancel: "Qoldirish", danger: true }))) return; await post("/panel/webhook/secret"); await g.reload(); setShow(true); toast("Yangi imzo kaliti tayyor"); };
  const off = async () => { if (!(await confirm({ title: "Webhookni oʻchirasizmi?", text: "Serveringizga xabar holati kelmay qoladi.", ok: "Oʻchirish", cancel: "Qoldirish", danger: true }))) return; await put("/panel/webhook", { url: "" }); await g.reload(); toast("Webhook oʻchirildi"); };
  return <><Head title="Webhook" p="Kod holatini serveringizga yetkazish." act={d && !d.url && !!d.items.length && <B k="btn-gold" onClick={() => setEdit(true)}><Ic n="plus" />Manzil qoʻshish</B>} /><Plane>
    {!d ? (g.error ? <Fail e={g.error} retry={g.reload} title="Webhook ochilmadi" /> : <Wait />) : !d.url && !d.items.length ? <Empty title="Manzil qoʻshilmagan" text="Kod yetsa yoki yetmasa, serveringizga oʻzimiz yozamiz."><B k="btn-gold" onClick={() => setEdit(true)}>Manzil qoʻshish</B></Empty> : <>
      {d.url && <Sec h="Manzil" x={<div className="row"><B k="btn-sm" onClick={test}>Sinab koʻrish</B></div>}><div className="list"><div className="li d-hook"><span className="li-t"><b className="d-url">{d.url}</b><span>Kod yetdi, oʻqildi, yetmadi</span></span><span className="li-e row"><B k="btn-quiet btn-sm" onClick={() => setEdit(true)}>Oʻzgartirish</B><B k="btn-quiet btn-sm btn-icon" label="Webhookni oʻchirish" onClick={off}><Ic n="trash" /></B></span></div>
        <div className="li d-hook"><span className="li-t"><b className="t-code d-url">{show ? d.secret : "whsec_••••••••••••••••"}</b><span>Imzo kaliti: soʻrov bizdan kelganini tekshirish uchun. <a className="link" {...link("/hujjatlar?mavzu=webhook")}>Qanday tekshiriladi</a></span></span><span className="li-e row"><B k="btn-quiet btn-sm btn-icon" label={show ? "Kalitni yashirish" : "Kalitni koʻrsatish"} onClick={() => setShow(!show)}><Ic n={show ? "eye-off" : "eye"} /></B><CopyBtn text={d.secret} k="btn-quiet btn-sm">Nusxalash</CopyBtn><B k="btn-quiet btn-sm btn-icon" label="Kalitni almashtirish" onClick={rotate}><Ic n="refresh" /></B></span></div></div></Sec>}
      <Sec h="Yuborilganlar" x={d.items.length ? <Chips label="Holat" v={f} set={setF} items={[["", "Hammasi"], ["xato", "Xato", bad.length]]} /> : undefined}>{list.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Voqea</th><th>Nima haqida</th><th>Serveringiz</th><th className="r">Javob vaqti</th><th className="r d-w">Urinish</th><th className="r">Vaqt</th></tr></thead><tbody>{list.map((x) => <tr key={x.id} {...row(() => setId(x.id))} aria-label={`${EV[x.event] ?? x.event}, batafsil`}><td className="c-main" data-m="m">{EV[x.event] ?? x.event}</td><td className="c-text" data-m="t">{to(x)}</td><td data-m="s"><span className={`st ${cls(x)}`}>{res(x)}</span></td><td className="c-num c-dim">{x.ms != null ? `${Math.round(x.ms)} ms` : ""}</td><td className="c-num c-dim d-w">{x.attempts}</td><td className="c-dim r" data-m="d">{short(x.created_at)}</td></tr>)}</tbody></table></div>
        : <p className="t-2">{f ? "Hamma voqea yetgan." : "Hali voqea boʻlmagan. Birinchi kod yetishi bilan shu yerda koʻrinadi."}</p>}</Sec></>}
  </Plane>{edit && <Edit url={d?.url ?? ""} onClose={() => setEdit(false)} />}
    {one && <Drawer title={EV[one.event] ?? one.event} sub={when(one.created_at)} onClose={() => setId("")} foot={<><CloseBtn />{one.status === "failed" && <B k="btn-gold" onClick={async () => { await post(`/panel/webhook/${one.id}/retry`); await g.reload(); toast("Qayta yuborilmoqda"); }}>Qayta yuborish</B>}</>}><dl className="kv"><dt>Serveringiz</dt><dd><span className={`st ${cls(one)}`}>{res(one)}</span></dd>{one.error && <><dt>Sabab</dt><dd>{one.error}</dd></>}<dt>Urinishlar</dt><dd>{one.attempts} / 3</dd>{one.ms != null && <><dt>Javob vaqti</dt><dd>{Math.round(one.ms)} ms</dd></>}</dl><Json h="Yuborilgan maʼlumot" v={one.payload} /></Drawer>}</>;
}
