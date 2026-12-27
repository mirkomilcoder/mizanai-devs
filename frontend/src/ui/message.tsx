import { useEffect, useRef, type ReactNode } from "react";
import { get, useGet } from "../lib/api";
import { phone, secs, som, time, timeS, when } from "../lib/format";
import { touched } from "../lib/me";
import { go } from "../lib/router";
import { useMe, useStore } from "../lib/store";
import { TIP } from "../lib/texts";
import type { MStatus, Msg } from "../lib/types";
import { CloseBtn, Drawer, Fail, Ic, Notice, St, Wait } from "./kit";

export const final = (s: MStatus) => s === "delivered" || s === "read" || s === "failed";
const Tick = () => <svg className="b-tick" viewBox="0 0 18 11" aria-hidden="true"><path d="m1 6 3.2 3.4L11 1.6" /><path d="m7.4 8.6.8.8L15.4 1.6" /></svg>;
export const Bubble = ({ code, at, tick = 0, draft }: { code: ReactNode; at: string | Date; tick?: 0 | 1 | 2 | 3; draft?: boolean }) =>
  <div className="b-tgw"><div className={`bubble b-bub b-telegram${draft ? " is-draft" : ""}`}><span className="b-otp">{code}</span><span className="b-meta" data-tick={tick}>{time(at)}<Tick /></span></div></div>;
export const tickOf = (m: Msg): 1 | 2 | 3 => (m.status === "read" ? 3 : m.status === "delivered" ? 2 : 1);
export const Phone = ({ children }: { children: ReactNode }) => <div className="device b-dev b-bg-telegram" role="img" aria-label="Kod mijoz telefonida shunday koʻrinadi"><div className="device-s"><div className="device-top"><span className="num">{time(new Date())}</span><span>4G</span></div>
  <div className="b-dh"><Ic n="back" /><span className="mono-av is-round b-vav"><Ic n="shield" /></span><span className="b-dn"><b>Verification Codes</b><small>rasmiy kodlar hisobi</small></span><Ic n="more" /></div><div className="device-b">{children}</div><div className="b-df-n">Bu yuboruvchiga javob yozib boʻlmaydi</div></div></div>;

/** Yuborilgan kodning yo'lini oxirigacha kuzatadi. */
export function useTrack(m: Msg | null, on: (m: Msg) => void) {
  const cb = useRef(on); cb.current = on; const id = m?.id, done = !m || final(m.status);
  useEffect(() => {
    if (!id || done) return;
    let n = 0, t = 0, live = true;
    const tick = async () => { try { const x = await get<Msg>(`/panel/messages/${id}`); if (!live) return; cb.current(x); if (final(x.status)) { touched(); return; } } catch { /* keyingi safar */ } if (live && ++n < 90) t = window.setTimeout(tick, n < 12 ? 700 : 3000); };
    t = window.setTimeout(tick, 350);
    return () => { live = false; clearTimeout(t); };
  }, [id, done]);
}

/** Jonli yuborishga nima to'sqinlik qilyapti. Test rejimida hech narsa. */
export function useGate(): { t: string; d: string; btn?: string; to?: string } | null {
  const me = useMe(), mode = useStore((s) => s.mode), pid = useStore((s) => s.project), v = me.user.verify;
  if (mode === "test") return null;
  if (!me.telegram_ready) return { t: "Jonli yuborish hali yoqilmagan", d: "Telegram ulanishi sozlanmoqda. Hozircha Test rejimida hammasini sinab koʻring." };
  if (me.require_verify && v !== "ok") return v === "pending" ? { t: "Hisobingiz tekshiruvda", d: "Tasdiqlanishi bilan jonli yuborish ochiladi. Test rejimi hozir ham ishlaydi.", btn: "Holatni koʻrish", to: "/profil?b=tasdiq" }
    : v === "rejected" ? { t: "Tasdiqlash rad etildi", d: me.user.verify_reason || "Maʼlumotni toʻgʻrilab, qayta yuboring.", btn: "Qayta yuborish", to: "/profil?b=tasdiq" }
      : { t: "Hisobingiz hali tasdiqlanmagan", d: "Jonli yuborish uchun hisobni tasdiqlang. Test rejimi hozir ham ishlaydi.", btn: "Tasdiqlash", to: "/profil?b=tasdiq" };
  const p = me.projects.find((x) => x.id === pid);
  if (p && !p.about && me.user.role !== "admin") return { t: "Loyihangiz haqida yozing", d: `“${p.name}” nima qiladi? Bir gap yetadi, keyin jonli yuborish ochiladi.`, btn: "Yozish", to: "/profil?loyiha=1" };
  if (me.limit.used < me.limit.max && me.limit.used_hour >= me.limit.hour) return { t: "Shu soat limiti tugadi", d: `Soatiga ${me.limit.hour} ta kod. Yangi soat boshlanganda ochiladi.`, ...(v !== "ok" && { btn: "Limitni oshirish", to: "/profil?b=tasdiq" }) };
  if (me.limit.used_month >= me.limit.month) return { t: "Oylik limit tugadi", d: `Oyiga ${me.limit.month} ta kod. Koʻproq kerak boʻlsa, yozing.`, btn: "Limitni oshirish", to: v === "ok" ? "/yordam?mavzu=limit" : "/profil?b=tasdiq" };
  if (me.limit.used >= me.limit.max) return { t: "Bugungi limit tugadi", d: `Kuniga ${me.limit.max} ta kod. Ertaga 00:00 da yangilanadi, ${v === "ok" ? "koʻproq kerak boʻlsa yozing" : `tasdiqlansangiz ${me.full_limit} ta boʻladi`}.`, btn: "Limitni oshirish", to: v === "ok" ? "/yordam?mavzu=limit" : "/profil?b=tasdiq" };
  if (me.user.balance < me.price) return { t: "Balans yetmaydi", d: `Bitta kod ${som(me.price)}, balansda ${som(me.user.balance)}.`, btn: "Toʻldirish", to: "/balans" };
  return null;
}
export const Gate = ({ g, bar }: { g: NonNullable<ReturnType<typeof useGate>>; bar?: boolean }) => <Notice k={`is-warn ${bar ? "notice-bar" : ""}`} ic="shield" title={g.t} act={g.btn && <button type="button" className="btn btn-sm btn-gold" onClick={() => go(g.to!)}>{g.btn}</button>}>{g.d}</Notice>;

const Li = ({ b, at, k = "", p }: { b: string; at?: string | null; k?: string; p?: string }) => <li className={`tl-i ${k}`}><b>{b}</b>{at && <time>{timeS(at)}</time>}{p && <p>{p}</p>}</li>;
export function Track({ m }: { m: Msg }) {
  const bad = m.status === "failed", ok = m.status === "delivered" || m.status === "read";
  return <ol className="tl"><Li b="Qabul qilindi" at={m.created_at} p={m.source === "api" ? "API orqali" : "Paneldan"} />
    <Li b="Telegramga yuborildi" at={m.sent_at} k={m.sent_at ? "" : "is-next"} />
    {bad ? <Li b="Yetmadi" at={m.failed_at} k="is-bad" p={m.error_message} /> : <Li b="Yetdi" at={m.delivered_at} k={ok ? "is-ok" : "is-next"} p={m.delivered_at ? `${secs(m.created_at, m.delivered_at)} soniyada` : undefined} />}
    {m.read_at && <Li b="Oʻqildi" at={m.read_at} k="is-ok" />}</ol>;
}
export function MessageView({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: m, error, reload } = useGet<Msg>(`/panel/messages/${id}`);
  useTrack(m ?? null, () => void reload());
  if (!m) return <Drawer title="Xabar" onClose={onClose}>{error ? <Fail e={error} retry={reload} title="Xabar ochilmadi" /> : <Wait k="list" />}</Drawer>;
  return <Drawer title={phone(m.to)} sub={`Telegram, ${when(m.created_at)}`} onClose={onClose} foot={<><CloseBtn /><button type="button" className="btn grow" onClick={() => { onClose(); go(`/telegram?to=${encodeURIComponent(m.to)}`); }}><Ic n="refresh" />Shu raqamga yangi kod</button></>}>
    <div className="stack stack-4" aria-live="polite">{m.status === "failed" && <Notice k="is-bad" ic="alert" title={m.error_message ?? "Yetmadi"}>{TIP[m.error ?? ""] ?? ""} Pul yechilmadi.</Notice>}<div className="b-slice b-bg-telegram"><Bubble code={m.code} at={m.created_at} tick={tickOf(m)} /></div></div>
    <Track m={m} />
    <dl className="kv"><dt>Holat</dt><dd><St s={m.status} /></dd><dt>Narx</dt><dd>{m.mode === "test" ? "Test, bepul" : som(m.price)}</dd><dt>Amal qiladi</dt><dd>{m.ttl >= 60 ? `${Math.round(m.ttl / 60)} daqiqa` : `${m.ttl} soniya`}</dd><dt>ID</dt><dd className="t-code">{m.id}</dd></dl>
    <p className="t-caption t-2">Kodning oʻzi xavfsizlik uchun saqlanmaydi, faqat chetki raqamlari koʻrinadi.</p></Drawer>;
}
