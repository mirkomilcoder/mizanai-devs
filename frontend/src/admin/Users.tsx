import { useEffect, useRef, useState } from "react";
import { post, stale, useGet, type ApiErr } from "../lib/api";
import { ago, date, initials, num, phone, short, som, uid, when } from "../lib/format";
import { refreshMe } from "../lib/me";
import { setQ, useRoute } from "../lib/router";
import { useMe } from "../lib/store";
import { ledgerName } from "../lib/texts";
import { sgn } from "../screens/Balance";
import { Area, B, Chips, CloseBtn, CopyBtn, Dialog, Drawer, Fail, Field, Head, Ic, Money, Notice, Plane, row, Search, Seg, St, Wait } from "../ui/kit";
import { confirm, menu, toast } from "../ui/layers";
import { vTag, type UOne, type URow } from "./types";

type F = "" | "kutmoqda" | "tasdiqlangan" | "yangi" | "bloklangan" | "admin";
const SUMS = [50000, 100000, 500000, 1000000];
const Tag = ({ u }: { u: Parameters<typeof vTag>[0] }) => { const [t, c] = vTag(u); return <span className={`st ${c}`}>{t}</span>; };

/** Balansga pul qo'shish yoki ayirish. Bitta oyna uchun bitta kalit: ikki marta bosilsa ham pul bir marta tushadi. */
function MoneyBox({ d, ticket }: { d: UOne; ticket?: number }) {
  const [plus, setPlus] = useState<"+" | "-">("+"), [sum, setSum] = useState(ticket ? String(ticket) : ""), [note, setNote] = useState(""), [e, setE] = useState<{ amount?: string; note?: string; top?: string }>({}), [busy, setBusy] = useState(false), key = useRef(uid()), n = Number(sum), u = d.user;
  const save = async () => {
    if (busy) return; const b = { amount: !n ? "Summani yozing." : n > 100_000_000 ? "Bir martada 100 000 000 soʻmgacha." : plus === "-" && n > u.balance ? `Balansda faqat ${som(u.balance)} bor.` : "", note: note.trim().length < 3 ? (plus === "+" ? "Izoh yozing, masalan: Click orqali toʻladi." : "Sababini yozing.") : "" };
    if (b.amount || b.note) return setE(b);
    if (!(await confirm({ title: `${som(n)} ${plus === "+" ? "qoʻshilsinmi" : "ayirilsinmi"}?`, text: `${u.name} ${u.surname}, ${phone(u.phone)}. Balans ${som(u.balance)} dan ${som(u.balance + (plus === "+" ? n : -n))} ga oʻzgaradi.`, ok: plus === "+" ? "Pul qoʻshish" : "Ayirish", danger: plus === "-" }))) return;
    setBusy(true);
    try { await post(`/admin/users/${u.id}/balance`, { amount: plus === "+" ? n : -n, note: note.trim(), key: key.current }); key.current = uid(); setSum(""); setNote(""); setE({}); toast(`${som(n)} ${plus === "+" ? "qoʻshildi" : "ayirildi"}`); refresh(u.id); } catch (x) { const q = x as ApiErr; if (q.code === "conflict") { key.current = uid(); refresh(u.id); } setE(q.field === "amount" ? { amount: q.message } : q.field === "note" ? { note: q.message } : { top: q.message }); }
    setBusy(false);
  };
  return <form className="panel ad-money" noValidate onSubmit={(x) => { x.preventDefault(); void save(); }}><div className="ad-bal"><span className="t-2">Balans</span><Money v={u.balance} c="t-figure-l" /></div>
    <Seg c="seg-block" label="Amal" v={plus} set={(v) => { setPlus(v); setE({}); }} items={[["+", "Pul qoʻshish"], ["-", "Ayirish"]]} />
    <Field label="Summa" lg inputMode="numeric" suf="soʻm" placeholder="0" value={sum ? num(n) : ""} err={e.amount} onChange={(x) => { setSum(x.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9)); setE({}); }} />
    <div className="chips wrap" role="group" aria-label="Tayyor summalar">{SUMS.map((s) => <button key={s} type="button" className="chip" aria-pressed={n === s} onClick={() => { setSum(String(s)); setE({}); }}>{num(s)}</button>)}</div>
    <Field label="Izoh" value={note} maxLength={200} placeholder={plus === "+" ? "Masalan, Click orqali toʻladi" : "Nega ayirilyapti"} hint="Foydalanuvchiga koʻrinmaydi, jurnalda qoladi." err={e.note} onChange={(x) => { setNote(x.target.value); setE({}); }} />
    {e.top && <p className="field-e" role="alert">{e.top}</p>}<B k={`${plus === "+" ? "btn-gold" : "btn-danger"} btn-block`} type="submit" busy={busy}>{plus === "+" ? (n ? `${som(n)} qoʻshish` : "Pul qoʻshish") : n ? `${som(n)} ayirish` : "Ayirish"}</B></form>;
}
const refresh = (id: number) => { stale(`/admin/users/${id}`); stale("/admin/users?"); stale("/admin/overview"); stale("/admin/audit"); void refreshMe().catch(() => {}); };

type Ask = { title: string; text: string; label: string; ok: string; danger?: boolean; run: (v: string) => Promise<unknown>; num?: boolean; init?: string };
function AskDialog({ a, onClose }: { a: Ask; onClose: () => void }) {
  const [v, setV] = useState(a.init ?? ""), [e, setE] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => { if (busy) return; if (!a.num && v.trim().length < 3) return setE("Yozish shart."); setBusy(true); try { await a.run(v.trim()); onClose(); } catch (x) { setE((x as ApiErr).message); setBusy(false); } };
  return <Dialog label={a.title} onClose={onClose} focus="input,textarea"><h2>{a.title}</h2><p>{a.text}</p><form className="stack np-form" noValidate onSubmit={(x) => { x.preventDefault(); void go(); }}>{a.num ? <Field label={a.label} inputMode="numeric" value={v} err={e} suf="ta" onChange={(x) => { setV(x.target.value.replace(/\D/g, "").slice(0, 7)); setE(""); }} /> : <Area label={a.label} rows={3} max={300} value={v} err={e} onChange={(x) => { setV(x); setE(""); }} />}<div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k={a.danger ? "btn-danger-fill" : "btn-gold"} type="submit" busy={busy}>{a.ok}</B></div></form></Dialog>;
}

export function UserView({ id, onClose, sum }: { id: number; onClose: () => void; sum?: number }) {
  const { data: d, error, reload } = useGet<UOne>(`/admin/users/${id}`), me = useMe(), [ask, setAsk] = useState<Ask | null>(null), [pw, setPw] = useState("");
  if (!d) return <Drawer title="Foydalanuvchi" onClose={onClose}>{error ? <Fail e={error} retry={reload} title="Ochilmadi" /> : <Wait k="list" />}</Drawer>;
  const u = d.user, self = u.id === me.user.id, act = async (p: string, b: unknown, msg: string) => { await post(`/admin/users/${id}/${p}`, b); refresh(id); toast(msg); };
  const approve = async () => { if (await confirm({ title: `${u.name} ${u.surname} tasdiqlansinmi?`, text: "Jonli kod yuborish ochiladi.", ok: "Tasdiqlash" })) await act("verify", { ok: true }, "Tasdiqlandi"); };
  const reject = () => setAsk({ title: "Rad etish", text: "Sababni foydalanuvchi koʻradi va qayta yuboradi.", label: "Sabab", ok: "Rad etish", danger: true, run: (reason) => act("verify", { ok: false, reason }, "Rad etildi, sababi yuborildi") });
  const more = (e: React.MouseEvent<HTMLButtonElement>) => menu(e.currentTarget, [
    { t: "Vaqtinchalik parol berish", ic: "lock", f: () => void (async () => { if (!(await confirm({ title: "Vaqtinchalik parol berilsinmi?", text: "Eski parol ishlamay qoladi va foydalanuvchi hamma qurilmadan chiqadi. Yangi parol bir marta koʻrinadi.", ok: "Parol yaratish" }))) return; try { const r = await post<{ password: string }>(`/admin/users/${id}/password`); setPw(r.password); refresh(id); } catch (x) { toast((x as Error).message, { bad: true }); } })() },
    { t: u.role === "admin" ? "Admin huquqini olish" : "Admin qilish", ic: "shield", f: () => void (async () => { const to = u.role === "admin" ? "user" : "admin"; if (await confirm({ title: to === "admin" ? "Admin qilinsinmi?" : "Admin huquqi olinsinmi?", text: to === "admin" ? `${u.name} hamma foydalanuvchini koʻradi va balanslarni oʻzgartira oladi.` : `${u.name} admin panelga kira olmay qoladi.`, ok: to === "admin" ? "Admin qilish" : "Huquqni olish", danger: true })) await act("role", { role: to }, "Saqlandi").catch((x) => toast(x.message, { bad: true })); })() }, "-",
    u.blocked ? { t: "Blokdan chiqarish", ic: "play", f: () => void act("block", { blocked: false }, "Blokdan chiqarildi").catch((x) => toast(x.message, { bad: true })) } : { t: "Bloklash", ic: "lock", bad: true, f: () => setAsk({ title: "Bloklash", text: "Kalitlari ishlamay qoladi va hisobdan chiqariladi. Pul balansda qoladi.", label: "Sabab, foydalanuvchi koʻradi", ok: "Bloklash", danger: true, run: (reason) => act("block", { blocked: true, reason }, "Bloklandi") }) },
  ]);
  return <><Drawer c="ad-drawer" title={<>{u.name} {u.surname}</>} sub={<span className="row row-wrap"><span className="num">{phone(u.phone)}</span><Tag u={u} />{u.role === "admin" && <span className="tag">Admin</span>}</span>} onClose={onClose} foot={<><CloseBtn />{!self && <button type="button" className="btn btn-drop" aria-haspopup="menu" aria-expanded="false" onClick={more}>Boshqa amallar</button>}</>}>
    {u.blocked && <Notice k="is-bad" ic="lock" title="Hisob bloklangan">{u.block_reason}</Notice>}
    {pw && <Notice k="is-ok" ic="lock" title="Vaqtinchalik parol"><span className="key"><code>{pw}</code><CopyBtn text={pw} k="btn-sm">Nusxalash</CopyBtn></span><span className="ad-pwn">Faqat hozir koʻrinadi. Egasiga bering, u Profilda almashtirsin.</span></Notice>}
    {u.verify === "pending" && <section className="panel ad-ver"><h3 className="t-headline">Tasdiqlash soʻrovi</h3><p className="ad-note">{u.verify_note}</p>{u.verify_requested_at && <p className="t-caption t-2">{when(u.verify_requested_at)}</p>}<div className="row"><B k="btn-danger" onClick={reject}>Rad etish</B><B k="btn-gold grow" onClick={approve}>Tasdiqlash</B></div></section>}
    <MoneyBox d={d} ticket={sum} />
    <section><div className="section-h"><h3 className="t-headline">Hisob</h3>{u.verify !== "ok" && u.verify !== "pending" && <B k="btn-sm" onClick={approve}>Tasdiqlash</B>}{u.verify === "ok" && !self && <B k="btn-quiet btn-sm" onClick={reject}>Tasdiqni bekor qilish</B>}</div><dl className="kv"><dt>Raqam</dt><dd>{u.phone_verified ? "Kod bilan tasdiqlangan" : "Tasdiqlanmagan"}</dd><dt>Yosh</dt><dd>{u.age}</dd><dt>Maqsad</dt><dd>{u.purpose}</dd><dt>Hisob ochgan</dt><dd>{date(u.created_at)}</dd><dt>Oxirgi kirish</dt><dd>{u.last_seen_at ? ago(u.last_seen_at) : "Yoʻq"}</dd>
      <dt>Kunlik limit</dt><dd className="ad-lim"><span>{num(u.used_today)} / {num(d.limits.day)}{u.daily_limit == null ? ", umumiy" : ""}</span><button type="button" className="link" onClick={() => setAsk({ title: "Kunlik limit", text: `Boʻsh qoldirsangiz, umumiy limit ishlaydi: ${num(d.default_limit)} ta.`, label: "Kuniga nechta kod", ok: "Saqlash", num: true, init: u.daily_limit == null ? "" : String(u.daily_limit), run: (v) => act("limit", { daily_limit: v ? +v : null }, "Limit saqlandi") })}>Oʻzgartirish</button></dd>
      <dt>Soatlik, oylik</dt><dd>{num(d.limits.hour)}, {num(d.limits.month)} ta</dd>{u.same_device > 0 && <><dt>Shu qurilmadan</dt><dd><span className="st st-wait">yana {num(u.same_device)} ta hisob</span></dd></>}{u.same_ip > 0 && <><dt>Shu internetdan</dt><dd>yana {num(u.same_ip)} ta hisob</dd></>}<dt>Jami yuborgan</dt><dd>{num(d.stats.sent)} ta{d.stats.bad ? `, ${num(d.stats.bad)} tasi yetmagan` : ""}</dd><dt>Jami sarflagan</dt><dd>{som(d.stats.spent)}</dd></dl></section>
    <section><h3 className="t-headline ad-h">Balans harakati</h3>{d.ledger.length ? <div className="list ad-list">{d.ledger.map((x) => <div key={x.id} className="li"><span className="li-t"><b>{ledgerName(x)}</b><span>{short(x.created_at)}{x.admin ? `, ${x.admin}` : ""}{x.note ? `. ${x.note}` : ""}</span></span><span className={`li-e num${x.amount > 0 ? " t-ok" : ""}`}>{sgn(x.amount)}</span></div>)}</div> : <p className="t-2">Hali harakat yoʻq.</p>}</section>
    <section><h3 className="t-headline ad-h">Oxirgi kodlar</h3>{d.messages.length ? <div className="list ad-list">{d.messages.map((m) => <div key={m.id} className="li"><span className="li-t"><b className="num">{phone(m.to)}</b><span>{short(m.created_at)}{m.mode === "test" ? ", test" : ""}{m.error_message ? `. ${m.error_message}` : ""}</span></span><span className="li-e"><St s={m.status} /></span></div>)}</div> : <p className="t-2">Hali kod yubormagan.</p>}</section>
    <section><h3 className="t-headline ad-h">Loyihalar</h3><div className="list ad-list">{d.projects.map((p) => <div key={p.id} className="li"><Ic n="folder" /><span className="li-t"><b>{p.name}</b><span>{p.keys} ta kalit{p.webhook_url ? ", webhook bor" : ""}</span></span></div>)}</div></section>
  </Drawer>{ask && <AskDialog a={ask} onClose={() => setAsk(null)} />}</>;
}

export default function Users() {
  const { q } = useRoute(), s = q.get("q") ?? "", f = (q.get("f") ?? "") as F, page = Number(q.get("page")) || 1, id = Number(q.get("id")) || 0, sum = Number(q.get("sum")) || undefined, g = useGet<{ items: URow[]; total: number; pages: number }>(`/admin/users?q=${encodeURIComponent(s)}&f=${f}&page=${page}`, { every: 30000 }), old = useRef(g.data);
  useEffect(() => { if (g.data) old.current = g.data; }, [g.data]);
  const d = g.data ?? old.current;
  return <><Head title="Foydalanuvchilar" p={d ? `${num(d.total)} ta hisob${f || s ? " topildi" : ""}` : "Hisoblar, balans va ruxsatlar"} /><Plane><div className="toolbar b-tool"><Search v={s} set={(v) => setQ({ q: v, page: "" })} ph="Ism yoki raqam" label="Foydalanuvchi qidirish" /><Chips label="Holat" v={f} set={(v) => setQ({ f: v, page: "" })} items={[["", "Hammasi"], ["kutmoqda", "Kutmoqda"], ["tasdiqlangan", "Tasdiqlangan"], ["yangi", "Yangi"], ["bloklangan", "Bloklangan"], ["admin", "Admin"]]} /></div>
    {!d ? (g.error ? <Fail e={g.error} retry={g.reload} title="Roʻyxat ochilmadi" /> : <Wait />) : !d.items.length ? <div className="empty b-none"><h3>Hech kim topilmadi</h3><p>Ismni, raqamni yoki holatni oʻzgartirib koʻring.</p><B onClick={() => setQ({ q: "", f: "", page: "" })}>Hammasini koʻrish</B></div>
      : <div aria-busy={!g.data || undefined}><div className="tbl-wrap"><table className="tbl ad-users"><thead><tr><th>Foydalanuvchi</th><th>Telefon</th><th>Holat</th><th className="r">Balans</th><th className="r">30 kunda</th><th className="r">Oxirgi kirish</th></tr></thead><tbody>{d.items.map((u) => <tr key={u.id} {...row(() => setQ({ id: String(u.id) }))} aria-selected={u.id === id} aria-label={`${u.name} ${u.surname}, batafsil`}><td className="c-main" data-m="m"><span className="ad-who"><span className="mono-av mono-av-sm is-round">{initials(u.name, u.surname)}</span><span className="clip">{u.name} {u.surname}</span>{u.role === "admin" && <span className="tag">Admin</span>}</span></td><td className="c-text num" data-m="t">{phone(u.phone)}</td><td data-m="s"><Tag u={u} /></td><td className="c-num" data-m="d">{som(u.balance)}</td><td className="c-num c-dim">{num(u.sent)} ta</td><td className="c-dim r">{u.last_seen_at ? ago(u.last_seen_at) : "Kirmagan"}</td></tr>)}</tbody></table></div>
        {d.pages > 1 && <div className="pager"><span>{page} / {d.pages} sahifa</span><div><button type="button" className="btn btn-quiet btn-sm" disabled={page <= 1} onClick={() => setQ({ page: String(page - 1) })}>Oldingi</button><button type="button" className="btn btn-quiet btn-sm" disabled={page >= d.pages} onClick={() => setQ({ page: String(page + 1) })}>Keyingi</button></div></div>}</div>}
  </Plane>{id > 0 && <UserView key={id} id={id} sum={sum} onClose={() => setQ({ id: "", sum: "" })} />}</>;
}
