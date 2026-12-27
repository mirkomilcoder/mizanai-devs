import { useEffect, useId, useState, type FormEvent } from "react";
import { post, type ApiErr } from "../lib/api";
import { phone, som } from "../lib/format";
import { touched } from "../lib/me";
import { useMe } from "../lib/store";
import { B, CloseBtn, CopyBtn, Drawer, Field, Ic, Notice } from "./kit";
import { toast } from "./layers";

/** Rasmni telefonda kichraytiradi: chek oʻqiladi, lekin sekin internetda ham tez ketadi. Joylashuv kabi yashirin maʼlumot ham qolmaydi. */
async function shrink(f: File): Promise<{ url: string; b64: string }> {
  const src = URL.createObjectURL(f);
  try {
    const im = new Image(); im.src = src; await im.decode();
    const k = Math.min(1, 1800 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    let url = ""; for (const q of [0.8, 0.6, 0.4]) { url = c.toDataURL("image/jpeg", q); if (url.length < 1_300_000) break; }
    return { url, b64: url.slice(url.indexOf(",") + 1) };
  } finally { URL.revokeObjectURL(src); }
}

export function TopupDrawer({ sum, onClose }: { sum: number; onClose: () => void }) {
  const me = useMe(), id = useId(), card = me.card!, [f, setF] = useState({ payer: `${me.user.name} ${me.user.surname}`, telegram: "" }), [img, setImg] = useState<{ url: string; b64: string } | null>(null), [e, setE] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [load, setLoad] = useState(false);
  const set = (k: keyof typeof f) => (x: { target: { value: string } }) => { setF({ ...f, [k]: x.target.value }); setE({ ...e, [k]: "" }); };
  const pick = async (file?: File) => { if (!file) return; setLoad(true); try { setImg(await shrink(file)); setE((x) => ({ ...x, image: "" })); } catch { setE((x) => ({ ...x, image: "Bu fayl rasm sifatida ochilmadi. Chekning skrinshotini tanlang." })); } setLoad(false); };
  useEffect(() => { const p = (x: ClipboardEvent) => { const i = [...(x.clipboardData?.files ?? [])].find((i) => i.type.startsWith("image/")); if (i) void pick(i); }; document.addEventListener("paste", p); return () => document.removeEventListener("paste", p); }, []);
  const send = async (ev?: FormEvent) => {
    ev?.preventDefault(); if (busy || load) return;
    const bad = { image: img ? "" : "Chek rasmini qoʻshing, usiz soʻrov ketmaydi.", payer: f.payer.trim().length < 3 ? "Pul oʻtkazgan odamning ismini yozing." : "", telegram: /^(https?:\/\/)?(t\.me\/)?@?[a-z]\w{4,31}$/i.test(f.telegram.trim()) ? "" : "Telegram nomini toʻliq yozing, masalan @sardor_dev." };
    if (Object.values(bad).some(Boolean)) { setE(bad); requestAnimationFrame(() => document.querySelector(".drawer .is-bad")?.scrollIntoView({ block: "center", behavior: "smooth" })); return; }
    setBusy(true);
    try { await post("/panel/topups", { amount: sum, payer: f.payer.trim(), telegram: f.telegram.trim(), image: img!.b64 }); touched(); onClose(); toast("Soʻrov adminga yuborildi"); }
    catch (x) { const q = x as ApiErr; setE({ [q.field || "top"]: q.message }); setBusy(false); }
  };
  return <Drawer c="tp" title={`${som(sum)} toʻldirish`} sub="Kartaga oʻtkazing, chekni shu yerdan yuboring" onClose={onClose} guard={() => !busy} foot={<><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold grow" busy={busy} onClick={() => void send()}>Adminga yuborish</B></>}>
    <div className="tp-card"><span className="t-caption t-2">Karta raqami</span><div className="tp-num"><b className="num">{card.number.replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ")}</b><CopyBtn text={card.number.replace(/\D/g, "")} k="btn-sm">Nusxalash</CopyBtn></div>{card.name && <span className="t-2">{card.name}</span>}</div>
    <Notice k="is-warn" ic="alert" title={`Diqqat: aynan ${som(sum)} yuboring`}>Undan kam yoki koʻp yuborilgan summa uchun admin javobgar emas va pulni qaytarib bermaydi.</Notice>
    <form className="stack" noValidate onSubmit={(x) => void send(x)}>
      <div className={`field ${e.image ? "is-bad" : ""}`}><span className="field-l">Chek rasmi</span><input id={id} className="vh" type="file" accept="image/*" aria-invalid={e.image ? true : undefined} onChange={(x) => { void pick(x.target.files?.[0]); x.target.value = ""; }} />
        <label htmlFor={id} className={`tp-pick${img ? " has" : ""}`}>{img ? <><img src={img.url} alt="Tanlangan chek" /><span className="btn btn-sm">Boshqa rasm</span></> : <><Ic n="receipt" /><b>{load ? "Rasm tayyorlanmoqda" : "Chek rasmini tanlash"}</b><span className="t-caption t-2">Summa va vaqt koʻrinib tursin</span></>}</label>{e.image && <p className="field-e" role="alert">{e.image}</p>}</div>
      <Field label="Pul oʻtkazgan odamning ismi" value={f.payer} maxLength={80} autoComplete="name" err={e.payer} onChange={set("payer")} />
      <Field label="Telegram nomingiz" value={f.telegram} maxLength={80} placeholder="@sardor_dev" autoCapitalize="none" spellCheck={false} err={e.telegram} onChange={set("telegram")} />
      <dl className="kv"><dt>Telefon raqamingiz</dt><dd className="num">{phone(me.user.phone)}</dd></dl>
      {e.top && <p className="field-e" role="alert">{e.top}</p>}</form></Drawer>;
}
