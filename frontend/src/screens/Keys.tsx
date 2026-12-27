import { useRef, useState } from "react";
import { del, post, stale, useGet } from "../lib/api";
import { ago, date } from "../lib/format";
import { refreshMe } from "../lib/me";
import { setQ, useRoute } from "../lib/router";
import { useMe, useStore } from "../lib/store";
import type { Key, Mode } from "../lib/types";
import { setMode } from "../Shell";
import { Code, code } from "../ui/code";
import { B, CloseBtn, CopyBtn, Drawer, Empty, Fail, Field, Head, Ic, Plane, row, Seg, useClose, Wait } from "../ui/kit";
import { confirm, copy, toast } from "../ui/layers";

const used = (k: Key) => (k.last_used_at ? ago(k.last_used_at) : "Hali ishlatilmagan");
function Fin({ ok }: { ok: boolean }) { const c = useClose(); return <button type="button" className={`btn grow${ok ? " btn-gold" : ""}`} onClick={c}>{ok ? "Tayyor" : "Yopish"}</button>; }

function NewKey({ onClose }: { onClose: () => void }) {
  const me = useMe(), cur = useStore((s) => s.mode), [name, setName] = useState(""), [mode, setM] = useState<Mode>(cur), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [key, setKey] = useState(""), [ok, setOk] = useState(false), sure = useRef(false), asking = useRef(false), closer = useRef<HTMLButtonElement>(null);
  const guard = () => {
    if (!key || ok || sure.current) return true;
    if (!asking.current) { asking.current = true; void confirm({ title: "Kalitni nusxaladingizmi?", text: "Yopilgandan keyin uni toʻliq koʻrib boʻlmaydi.", ok: "Nusxalash", cancel: "Nusxalamay yopish" }).then(async (y) => { asking.current = false; if (y) { if (!(await copy(key, null, "Kalit nusxalandi"))) return; setOk(true); } sure.current = true; closer.current?.click(); }); }
    return false;
  };
  const make = async () => { if (busy) return; if (!name.trim()) return setErr("Kalitga nom bering."); setBusy(true); try { const r = await post<{ key: string }>("/panel/keys", { name: name.trim(), mode }); setKey(r.key); if (mode !== cur) setMode(mode); stale("/panel/keys"); void refreshMe(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const c = code("/telegram/send", { to: mode === "test" ? "+998901234567" : `+${me.user.phone.replace(/\D/g, "")}`, code: "482913" });
  c.curl = `export MIZAN_KEY="${key}"\n\n${c.curl}`;
  return <Drawer title={key ? (mode === "test" ? "Yangi test kaliti" : "Yangi kalit") : "Kalit yaratish"} onClose={onClose} guard={guard} focus={key ? undefined : "input"} foot={key ? <Fin ok={ok} /> : <><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold grow" busy={busy} onClick={() => void make()}>Kalit yaratish</B></>}><HiddenClose r={closer} />
    {key ? <><div className="stack stack-3"><div className="key"><code>{key}</code><CopyBtn text={key} onDone={() => setOk(true)} /></div><p className="t-caption t-2">Kalit faqat hozir toʻliq koʻrinadi. Nusxalab, xavfsiz joyga saqlang.</p></div>
      <section className="stack stack-3"><div><h3 className="t-strong">Shu kalit bilan birinchi soʻrov</h3><p className="t-caption t-2">{mode === "test" ? "Kod haqiqatda ketmaydi, pul yechilmaydi." : "Kod oʻz raqamingizga boradi."}</p></div><Code c={c} /></section></>
      : <form className="stack stack-6" noValidate onSubmit={(e) => { e.preventDefault(); void make(); }}><Field label="Nomi" value={name} err={err} maxLength={50} placeholder="Masalan, Doʻkon serveri" hint="Qaysi server ishlatishini yozing, keyin adashmaysiz." onChange={(e) => { setName(e.target.value); setErr(""); }} /><div className="field"><span className="field-l">Rejim</span><Seg c="seg-block" label="Rejim" v={mode} set={setM} items={[["live", "Jonli"], ["test", "Test"]]} /><p className="field-h">{mode === "live" ? "Kodlar haqiqiy odamlarga ketadi, balansdan pul yechiladi." : "Kod ketmaydi, pul yechilmaydi. Dasturingizni sinash uchun."}</p></div></form>}</Drawer>;
}
function HiddenClose({ r }: { r: React.RefObject<HTMLButtonElement | null> }) { const c = useClose(); return <button ref={r} type="button" hidden onClick={c} />; }

function One({ k, onClose }: { k: Key; onClose: () => void }) {
  const kill = async () => {
    if (!(await confirm({ title: `“${k.name}” kalitini oʻchirasizmi?`, text: k.last_used_at ? `Oxirgi marta ishlatilgan: ${ago(k.last_used_at).toLowerCase()}. Oʻchirilsa, shu kalitli server kod yubora olmay qoladi. Qaytarib boʻlmaydi.` : "Bu kalit hali ishlatilmagan. Qaytarib boʻlmaydi.", ok: "Kalitni oʻchirish", cancel: "Qoldirish", danger: true }))) return;
    await del(`/panel/keys/${k.id}`); stale("/panel/keys"); void refreshMe(); onClose(); toast(`“${k.name}” kaliti oʻchirildi`);
  };
  return <Drawer title={k.name} sub={k.mode === "test" ? "Test kaliti" : "Jonli kalit"} onClose={onClose} foot={<B k="btn-danger" onClick={kill}><Ic n="trash" />Kalitni oʻchirish</B>}><dl className="kv"><dt>Kalit</dt><dd className="t-code">{k.mask}</dd><dt>Oxirgi ishlatilgan</dt><dd>{used(k)}</dd><dt>Yaratilgan</dt><dd>{date(k.created_at)}</dd></dl><p className="t-caption t-2">Kalitning oʻzi bizda ham toʻliq saqlanmaydi. Yoʻqotgan boʻlsangiz, yangisini yarating va buni oʻchiring.</p></Drawer>;
}

export default function Keys() {
  const { q } = useRoute(), mode = useStore((s) => s.mode), g = useGet<Key[]>("/panel/keys"), [id, setId] = useState(0), list = g.data?.filter((k) => k.mode === mode), one = g.data?.find((k) => k.id === id), open = () => setQ({ yangi: "1" });
  return <><Head title="API kalitlar" p="Dasturingiz uchun kalit." act={!!list?.length && <B k="btn-gold" onClick={open}><Ic n="plus" />Kalit yaratish</B>} /><Plane><Seg c="seg-mode seg-block only-phone d-mode" label="Rejim" v={mode} set={setMode} items={[["live", "Jonli"], ["test", "Test"]]} />
    {!list ? (g.error ? <Fail e={g.error} retry={g.reload} title="Kalitlar ochilmadi" /> : <Wait />) : !list.length ? <Empty title={mode === "test" ? "Hali test kaliti yoʻq" : "Hali jonli kalit yoʻq"} text={mode === "test" ? "Test kaliti bilan kodingizni pul sarflamay sinaysiz." : "Kalit dasturingizga kod yuborish huquqini beradi."}><B k="btn-gold" onClick={open}>Kalit yaratish</B></Empty>
      : <><div className="tbl-wrap"><table className="tbl d-keys"><thead><tr><th>Nomi</th><th>Kalit</th><th>Oxirgi ishlatilgan</th><th className="r">Yaratilgan</th></tr></thead><tbody>{list.map((k) => <tr key={k.id} {...row(() => setId(k.id))} aria-label={`${k.name}, batafsil`}><td className="c-main" data-m="m">{k.name}</td><td className="c-text" data-m="t"><span className="key-mask">{k.mask}</span></td><td className="c-dim" data-m="s">{used(k)}</td><td className="c-dim r">{date(k.created_at)}</td></tr>)}</tbody></table></div>
        <p className="d-note"><Ic n="shield" c="ic-sm" /><span>Kalitni telefon ilovasi yoki sayt kodiga ochiq yozmang. U faqat serveringizda tursin.</span></p></>}
  </Plane>{q.get("yangi") && <NewKey onClose={() => setQ({ yangi: "" })} />}{one && <One k={one} onClose={() => setId(0)} />}</>;
}
