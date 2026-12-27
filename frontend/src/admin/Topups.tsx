import { useState } from "react";
import { post, stale, useGet, type ApiErr } from "../lib/api";
import { phone, short, som, when } from "../lib/format";
import { go, setQ } from "../lib/router";
import type { Paged } from "../lib/types";
import { Area, B, CloseBtn, Drawer, Empty, Fail, Notice, Wait } from "../ui/kit";
import { confirm, toast } from "../ui/layers";
import { Pdf } from "./FileView";
import type { Topup } from "./types";

function One({ t, onClose, reload }: { t: Topup; onClose: () => void; reload: () => unknown }) {
  const [no, setNo] = useState(false), [v, setV] = useState(""), [e, setE] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState(false), src = `/api/admin/topups/${t.id}/receipt`;
  const send = async (ok: boolean) => {
    if (busy) return; if (!ok && v.trim().length < 3) return setE("Sababini yozing, foydalanuvchi koʻradi.");
    if (ok && !(await confirm({ title: `Balansga ${som(t.amount)} qoʻshilsinmi?`, text: `${t.user}. Kartangizga aynan shu summa tushganini tekshiring.`, ok: "Qoʻshish" }))) return;
    setBusy(true); try { await post(`/admin/topups/${t.id}`, { ok, reason: v.trim() }); toast(ok ? `${som(t.amount)} qoʻshildi` : "Rad etildi, sababi yuborildi"); for (const p of ["/admin/overview", "/admin/users", "/admin/audit"]) stale(p); await reload(); onClose(); } catch (x) { setE((x as ApiErr).message); setBusy(false); void reload(); }
  };
  return <Drawer c="tp" title={som(t.amount)} sub={`Soʻrov ${t.id}, ${when(t.created_at)}`} onClose={onClose} foot={t.status !== "pending" ? <CloseBtn /> : no ? <><B k="btn-quiet" onClick={() => { setNo(false); setE(""); }}>Orqaga</B><B k="btn-danger-fill grow" busy={busy} onClick={() => void send(false)}>Rad etish</B></> : <><B k="btn-danger" onClick={() => setNo(true)}>Rad etish</B><B k="btn-gold grow" busy={busy} onClick={() => void send(true)}>Tasdiqlash</B></>}>
    {t.status === "rejected" && <Notice k="is-bad" ic="alert" title={`Rad etgan: ${t.admin}`}>{t.reason}</Notice>}{t.status === "approved" && <Notice k="is-ok" ic="check" title={`Tasdiqlagan: ${t.admin}`}>{t.decided_at && when(t.decided_at)}</Notice>}
    {no && <Area label="Rad etish sababi" rows={3} max={300} value={v} err={e} focus ph="Masalan: kartaga pul tushmagan" onChange={(x) => { setV(x); setE(""); }} />}{!no && e && <p className="field-e" role="alert">{e}</p>}
    <dl className="kv"><dt>Pul oʻtkazgan</dt><dd>{t.payer}</dd><dt>Telegram</dt><dd><a className="link" href={`https://t.me/${t.telegram}`} target="_blank" rel="noopener noreferrer">@{t.telegram}</a></dd><dt>Telefon</dt><dd><a className="link num" href={`tel:${t.phone}`}>{phone(t.phone)}</a></dd><dt>Hisob</dt><dd><button type="button" className="link" onClick={() => go(`/admin/foydalanuvchilar?id=${t.user_id}`)}>{t.user}</button></dd><dt>Hozirgi balans</dt><dd>{som(t.balance)}</dd>{t.ip && <><dt>IP</dt><dd className="num">{t.ip}</dd></>}</dl>
    {t.pdf ? <Pdf src={src.slice(4)} /> : bad ? <p className="t-2">Chek rasmi ochilmadi.</p> : <a className="tp-img" href={src} target="_blank" rel="noopener" aria-label="Chekni katta ochish"><img src={src} alt={`Chek, ${som(t.amount)}`} onError={() => setBad(true)} /></a>}</Drawer>;
}

export function Topups({ st, page }: { st: "pending" | "approved" | "rejected"; page: number }) {
  const { data: d, error, reload } = useGet<Paged<Topup>>(`/admin/topups?status=${st}&page=${page}`, { every: 15000 }), [t, setT] = useState<Topup | null>(null);
  return <>{!d ? (error ? <Fail e={error} retry={reload} title="Soʻrovlar ochilmadi" /> : <Wait k="list" />) : !d.items.length ? <Empty title={st === "pending" ? "Hammasi koʻrilgan" : "Bunday soʻrov yoʻq"} text="Kimdir kartaga oʻtkazib chek yuborsa, shu yerda koʻrinadi." />
    : <><div className="list ad-tk">{d.items.map((x) => <button key={x.id} type="button" className="li li-go" onClick={() => setT(x)}><span className="li-t"><b>{som(x.amount)}</b><span>{x.payer}, @{x.telegram}</span></span><span className="li-e ad-tkw"><span className="num">{phone(x.phone)}</span><small>{short(x.created_at)}</small></span></button>)}</div>
      {(page > 1 || d.more) && <div className="pager"><span>{page}-sahifa</span><div><button type="button" className="btn btn-quiet btn-sm" disabled={page <= 1} onClick={() => setQ({ page: String(page - 1) })}>Oldingi</button><button type="button" className="btn btn-quiet btn-sm" disabled={!d.more} onClick={() => setQ({ page: String(page + 1) })}>Keyingi</button></div></div>}</>}
    {t && <One key={t.id} t={t} reload={reload} onClose={() => setT(null)} />}</>;
}
