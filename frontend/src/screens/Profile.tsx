import { useEffect, useState, type ReactNode } from "react";
import { logout } from "../App";
import { CURVE } from "../brand";
import { post, put, useGet, type ApiErr } from "../lib/api";
import { date, device, initials, num, phone, when } from "../lib/format";
import { refreshMe, signedOut } from "../lib/me";
import { go, link, setQ, useRoute } from "../lib/router";
import { setState, useMe, useStore } from "../lib/store";
import { KIND } from "../lib/texts";
import type { Device, FileT, Kind } from "../lib/types";
import { verifyText } from "../Shell";
import { Area, B, CloseBtn, Dialog, Field, Head, Html, Ic, Notice, Pass, Plane, Sec, Seg } from "../ui/kit";
import { Attach } from "../ui/files";
import { ProjectDialog } from "../ui/project";
import { confirm, toast } from "../ui/layers";
import { Meter, pwErr } from "./Login";

type K = "name" | "surname" | "age" | "purpose";
const F: Record<K, { l: string; bad: (v: string) => string }> = { name: { l: "Ism", bad: (v) => (v.length > 1 ? "" : "Ismingizni yozing.") }, surname: { l: "Familiya", bad: (v) => (v.length > 1 ? "" : "Familiyangizni yozing.") }, age: { l: "Yosh", bad: (v) => (+v >= 16 && +v <= 100 ? "" : "Yosh 16 dan 100 gacha boʻlsin.") }, purpose: { l: "Maqsad", bad: (v) => (v.length > 1 ? "" : "Maqsadingizni yozing.") } };
const Row = ({ l, v, children }: { l: string; v: ReactNode; children?: ReactNode }) => <div className="d-row"><span className="t-2">{l}</span><b>{v}</b>{children}</div>;

function Edit({ k, onDone }: { k: K; onDone: () => void }) {
  const u = useMe().user, [v, setV] = useState(String(u[k])), [e, setE] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { const x = v.trim(), b = F[k].bad(x); if (b) return setE(b); if (busy) return; setBusy(true); try { await put("/panel/me", { name: u.name, surname: u.surname, age: u.age, purpose: u.purpose, [k]: k === "age" ? +x : x }); await refreshMe(); toast("Saqlandi"); onDone(); } catch (q) { setE((q as ApiErr).message); setBusy(false); } };
  return <form className="d-row is-edit" noValidate onSubmit={(x) => { x.preventDefault(); void save(); }} onKeyDown={(x) => x.key === "Escape" && onDone()}><label className="t-2">{F[k].l}</label><Field aria-label={F[k].l} autoFocus inputMode={k === "age" ? "numeric" : "text"} maxLength={k === "purpose" ? 120 : k === "age" ? 3 : 60} value={v} err={e} onChange={(x) => { setV(k === "age" ? x.target.value.replace(/\D/g, "") : x.target.value); setE(""); }} /><div className="row"><B k="btn-gold" type="submit" busy={busy}>Saqlash</B><B k="btn-quiet" onClick={onDone}>Qoldirish</B></div></form>;
}
function PwDialog({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ old: "", a: "", b: "" }), [e, setE] = useState<Record<string, string>>({}), [show, setShow] = useState(false), [busy, setBusy] = useState(false), on = (k: "old" | "a" | "b") => ({ value: f[k], err: e[k], show, setShow, onChange: (x: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: x.target.value }); setE({ ...e, [k]: "" }); } });
  const save = async () => { const b = { old: f.old ? "" : "Hozirgi parolni yozing.", a: pwErr(f.a), b: f.a !== f.b ? "Parollar bir xil emas." : "" }; if (b.old || b.a || b.b) return setE(b); if (busy) return; setBusy(true); try { await post("/panel/me/password", { old: f.old, password: f.a }); onClose(); toast("Parol almashtirildi. Boshqa qurilmalar hisobdan chiqdi."); } catch (x) { const q = x as ApiErr; setE({ [q.field === "password" ? "a" : "old"]: q.message }); setBusy(false); } };
  return <Dialog label="Parolni almashtirish" onClose={onClose} focus="input"><h2>Parolni almashtirish</h2><form className="stack np-form" noValidate onSubmit={(x) => { x.preventDefault(); void save(); }}><Pass label="Hozirgi parol" autoComplete="current-password" {...on("old")} /><Pass label="Yangi parol" autoComplete="new-password" {...on("a")} /><Meter p={f.a} /><Pass label="Yangi parolni takrorlang" autoComplete="new-password" {...on("b")} /><div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold" type="submit" busy={busy}>Almashtirish</B></div></form></Dialog>;
}
function VerDialog({ onClose }: { onClose: () => void }) {
  const me = useMe(), u = me.user, up = u.verify === "ok", KS = (["person", "yatt", "mchj"] as Kind[]).filter((x) => !up || x !== u.kind), [kind, setKind] = useState<Kind>(KS[0]), [f, setF] = useState({ note: "", org: u.org, stir: u.stir }), [fl, setFl] = useState<FileT[]>([]), [load, setLoad] = useState(false), [e, setE] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), biz = kind !== "person";
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setE((x) => ({ ...x, [k]: "" })); };
  const send = async () => {
    if (busy || load) return; const n = f.stir.replace(/\D/g, "").length;
    const bad = { note: f.note.trim().length < 5 ? "Bir-ikki gap yozing." : "", org: biz && f.org.trim().length < 3 ? "Guvohnomadagi toʻliq nomni yozing." : "", stir: !biz || n === 9 || (kind === "yatt" && n === 14) ? "" : kind === "mchj" ? "STIR 9 ta raqam boʻladi." : "STIR (9 ta raqam) yoki JSHSHIR (14 ta raqam) yozing.", files: biz && !fl.length ? "Guvohnoma rasmini yoki PDF ini biriktiring." : "" };
    if (Object.values(bad).some(Boolean)) return setE(bad);
    setBusy(true); try { await post("/panel/me/verify", { note: f.note.trim(), kind, files: fl.map((x) => x.id), ...(biz && { org: f.org.trim(), stir: f.stir }) }); await refreshMe(); onClose(); toast("Soʻrov yuborildi"); } catch (x) { const q = x as ApiErr; setE({ [q.field || "note"]: q.message }); setBusy(false); }
  };
  return <Dialog label="Hisobni tasdiqlash" onClose={onClose}><h2>{up ? "Hisob turini oʻzgartirish" : "Hisobni tasdiqlash"}</h2><p>{up ? "Tekshirilguncha hisobingiz hozirgidek ishlayveradi." : "Soʻrovni MIZAN jamoasi koʻrib chiqadi."}</p><form className="stack np-form" noValidate onSubmit={(x) => { x.preventDefault(); void send(); }}>
    <div className="field"><span className="field-l">Siz kimsiz</span><Seg c="seg-block" label="Hisob turi" v={kind} set={(x) => { setKind(x); setE({}); }} items={KS.map((x) => [x, KIND[x]])} /><p className="field-h">{me.levels[{ person: 1, yatt: 2, mchj: 3 }[kind]].projects} tagacha loyiha ochasiz.</p></div>
    {biz && <><Field label={kind === "mchj" ? "MChJ nomi" : "YATT nomi yoki ism-familiya"} value={f.org} maxLength={120} err={e.org} onChange={(x) => set("org")(x.target.value)} /><Field label={kind === "mchj" ? "STIR" : "STIR yoki JSHSHIR"} inputMode="numeric" maxLength={17} value={f.stir} err={e.stir} onChange={(x) => set("stir")(x.target.value)} /></>}
    <Area label="Kodlarni nima uchun yuborasiz" value={f.note} err={e.note} max={600} rows={3} ph="Masalan: onlayn doʻkonim, mijoz kirganda kod yuboraman" onChange={set("note")} />
    {biz && <Attach v={fl} set={(x) => { setFl(x); setE((y) => ({ ...y, files: "" })); }} onBusy={setLoad} label="Guvohnomani biriktirish" hint="Roʻyxatdan oʻtganlik guvohnomasi: rasm yoki PDF." err={e.files} />}
    <div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold" type="submit" busy={busy} disabled={load}>Soʻrov yuborish</B></div></form></Dialog>;
}
/** Darajalar: xabar limiti foydalanuvchiga bitta, hamma loyihasi shundan sarflaydi */
function Levels() {
  const me = useMe(), now = me.user.verify === "ok" ? { person: 1, yatt: 2, mchj: 3 }[me.user.kind] : 0, L = me.levels.map((x, i) => ({ ...(i === now && me.own_limit ? { hour: me.limit.hour, day: me.limit.max, month: me.limit.month, projects: x.projects } : x), n: ["Faqat raqam", "Tasdiqlangan", "YATT", "MChJ"][i] }));
  return <table className="d-lv"><thead><tr><th>Daraja</th><th>Loyiha</th><th>Soatiga</th><th>Kuniga</th><th>Oyiga</th></tr></thead><tbody>{L.map((x, i) => <tr key={x.n} className={i === now ? "is-on" : ""}><th scope="row">{x.n}{i === now && <span>sizniki</span>}</th><td>{num(x.projects)}</td><td>{num(x.hour)}</td><td>{num(x.day)}</td><td>{num(x.month)}</td></tr>)}</tbody></table>;
}

function Devices() {
  const { data: d, reload } = useGet<Device[]>("/panel/me/sessions");
  const close = async () => { if (!(await confirm({ title: "Boshqa qurilmalardan chiqilsinmi?", text: "Faqat shu qurilmada hisob ochiq qoladi.", ok: "Chiqarish" }))) return; try { await post("/panel/me/sessions/close"); await reload(); toast("Boshqa qurilmalar chiqarildi"); } catch (x) { toast((x as Error).message, { bad: true }); } };
  if (!d) return null;
  return <Sec h="Qurilmalar" c="d-o4" x={d.length > 1 && <B k="btn-quiet btn-sm" onClick={() => void close()}>Boshqalarini chiqarish</B>}><div className="list d-dev">{d.map((s) => <div key={s.id} className="li"><span className="li-t"><b>{device(s.agent)}</b><span>{when(s.created_at)}{s.ip ? `, ${s.ip}` : ""}</span></span>{s.current && <span className="li-e st st-ok">Shu qurilma</span>}</div>)}</div></Sec>;
}

export default function Profile() {
  const me = useMe(), u = me.user, L = me.limit, theme = useStore((s) => s.theme), pid = useStore((s) => s.project), { q } = useRoute(), [edit, setEdit] = useState<K | null>(null), [dlg, setDlg] = useState<"" | "pw" | "ver" | "proj">(q.get("loyiha") ? "proj" : ""), b = q.get("b");
  useEffect(() => { if (b) requestAnimationFrame(() => document.getElementById(b)?.scrollIntoView({ block: "center" })); }, [b]);
  const tag = <span className={`st ${u.verify === "ok" ? "st-ok" : u.verify === "rejected" ? "st-bad" : u.verify === "pending" ? "st-wait" : ""}`}>{u.verify === "ok" ? "Tasdiqlangan" : u.verify === "pending" ? "Tekshiruvda" : u.verify === "rejected" ? "Rad etildi" : "Tasdiqlanmagan"}</span>;
  const out = async () => { if (!(await confirm({ title: "Hisobdan chiqasizmi?", text: "Qayta kirish uchun raqam va parol kerak boʻladi.", ok: "Chiqish" }))) return; await logout(); signedOut(); history.replaceState(null, "", "/"); go("/kirish", { replace: true }); };
  return <><Head title="Profil" p="Shaxsiy maʼlumot, limit, sozlama."><div className="only-phone d-who"><span className="mono-av mono-av-lg is-round">{initials(u.name, u.surname)}</span><span className="li-t"><b>{u.name} {u.surname}</b><span>{verifyText(me)}</span></span></div></Head><Plane><div className="d-prof"><div className="d-pa">
    <Sec h="Hisobni tasdiqlash" x={tag} c="d-o1" id="tasdiq">{u.verify === "ok" && u.verify_reason && !u.kind_ask && <Notice k="is-bad" ic="alert" title="Tur oʻzgartirish rad etildi">{u.verify_reason}</Notice>}{u.verify === "ok" ? <div className="f-vok"><span className="f-vic is-ok"><Ic n="shield" /></span><div><b className="t-strong">{KIND[u.kind]}{u.kind !== "person" && u.org ? `: ${u.org}` : ""}</b><p className="t-2">{u.kind_ask ? `${KIND[u.kind_ask]} soʻrovi koʻrib chiqilmoqda.` : u.verified_at ? `${date(u.verified_at)} tasdiqlangan.` : "Tasdiqlangan."}</p>{!u.kind_ask && u.kind !== "mchj" && <div className="notice-a"><B k="btn-sm" onClick={() => setDlg("ver")}>YATT yoki MChJ qilish</B></div>}</div></div>
      : u.verify === "pending" ? <div className="f-vok"><span className="f-vic"><Ic n="clock" /></span><div><b className="t-strong">Soʻrovingiz koʻrib chiqilmoqda</b><p className="t-2">Natija shu yerda koʻrinadi. Hozircha Test rejimida ishlayvering.</p></div></div>
        : <>{u.verify === "rejected" && <Notice k="is-bad" ic="alert" title="Soʻrov rad etildi">{u.verify_reason}</Notice>}<div className="f-vok d-under"><span className="f-vic"><Ic n="shield" /></span><div><b className="t-strong">{me.require_verify ? "Jonli yuborish uchun tasdiqlang" : `Kuniga ${num(me.full_limit)} tagacha kod yuboring`}</b><p className="t-2">Loyihalar ham koʻpayadi: shaxsga {me.levels[1].projects}, YATT ga {me.levels[2].projects}, MChJ ga {me.levels[3].projects} ta.</p><div className="notice-a"><B k="btn-gold" onClick={() => setDlg("ver")}>{u.verify === "rejected" ? "Qayta yuborish" : "Tasdiqlash"}</B></div></div></div></>}</Sec>
    <Sec h="Limit" c="d-o1" id="limit"><div className="d-lim"><div><span className="t-figure-l">{num(Math.min(L.used, L.max))}<span className="d-of"> / {num(L.max)}</span></span><span className="t-2">bugungi kod</span></div>{L.used >= L.max && <span className="st st-wait">Bugunga tugadi</span>}</div><Html tag="div" h={CURVE.meter({ value: Math.min(L.used, L.max), max: Math.max(1, L.max), stop: L.used >= L.max, label: "Bugungi kod limiti" })} /><div className="d-lims"><div><span>Shu soatda</span><b>{num(L.used_hour)} / {num(L.hour)}</b></div><div><span>Shu oyda</span><b>{num(L.used_month)} / {num(L.month)}</b></div></div><Levels /><div className="d-under d-raise"><p className="t-2">{u.verify === "ok" ? "Kod limiti umumiy: hamma loyihangiz shundan sarflaydi." : "Kod limiti umumiy: hamma loyihangiz shundan sarflaydi. Koʻproq kerak boʻlsa, hisobni tasdiqlang."}</p>{u.verify === "ok" ? <B onClick={() => go("/yordam?mavzu=limit")}>Limitni oshirish</B> : u.verify !== "pending" && <B onClick={() => setDlg("ver")}>Limitni oshirish</B>}</div></Sec>
    <Devices /><Sec h="Shaxsiy maʼlumot" c="d-o4"><div className="d-data">{(Object.keys(F) as K[]).map((k) => edit === k ? <Edit key={k} k={k} onDone={() => setEdit(null)} /> : <Row key={k} l={F[k].l} v={u[k]}><B k="btn-quiet btn-sm" label={`${F[k].l}: oʻzgartirish`} onClick={() => setEdit(k)}>Oʻzgartirish</B></Row>)}<Row l="Telefon, kirish uchun" v={phone(u.phone)}><span /></Row><Row l="Parol" v="••••••••"><B k="btn-quiet btn-sm" onClick={() => setDlg("pw")}>Almashtirish</B></Row></div></Sec></div>
    <div className="d-pc"><Sec h="Koʻrinish" c="d-o2"><Seg c="seg-block" label="Koʻrinish" v={theme} set={(t) => setState({ theme: t })} items={[["dark", "Qorongʻi"], ["light", "Yorugʻ"]]} /></Sec>
      <Sec h="Loyihalar" c="d-o3" x={<span className="t-caption t-2 num">{me.projects.length} / {me.project_max}</span>}><div className="list">{me.projects.map((p) => <button key={p.id} type="button" className="li li-go" onClick={() => { if (p.id === pid) setDlg("proj"); else setState({ project: p.id }); }}><span className="mono-av mono-av-sm">{initials(p.name)}</span><span className="li-t"><b>{p.name}</b><span>{!p.about ? "Nima qilishi yozilmagan" : `${p.keys} ta kalit${p.id === pid ? ", hozir ochiq" : ""}`}</span></span><span className="li-e t-caption t-2">{p.id === pid ? "Tahrirlash" : "Oʻtish"}</span></button>)}</div></Sec>
      <section className="section d-o6"><div className="list">{u.role === "admin" && <a className="li li-go" {...link("/admin")}><Ic n="shield" /><span className="li-t"><b>Admin panel</b><span>Foydalanuvchilar, balans, sozlamalar</span></span></a>}<a className="li li-go" {...link("/yordam")}><Ic n="help" /><span className="li-t"><b>Yordam</b><span>Savollar va murojaat</span></span></a></div><button type="button" className="btn btn-block d-out" onClick={() => void out()}><Ic n="logout" />Hisobdan chiqish</button></section></div>
  </div></Plane>{dlg === "pw" && <PwDialog onClose={() => setDlg("")} />}{dlg === "ver" && <VerDialog onClose={() => setDlg("")} />}{dlg === "proj" && <ProjectDialog p={me.projects.find((p) => p.id === pid)} onClose={() => { setDlg(""); if (q.get("loyiha")) setQ({ loyiha: "" }); }} />}</>;
}
