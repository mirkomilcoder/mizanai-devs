import { useEffect, useState } from "react";
import { put, stale, useGet, type ApiErr } from "../lib/api";
import { num } from "../lib/format";
import { refreshMe } from "../lib/me";
import { B, Fail, Field, Head, Plane, Sec, Switch, Wait } from "../ui/kit";
import { toast } from "../ui/layers";
import type { Conf } from "./types";

const N: ["price_telegram" | "basic_daily" | "hourly_limit" | "daily_limit" | "monthly_limit" | "welcome_bonus", string, string, string][] = [["price_telegram", "Bitta Telegram kodi narxi", "soʻm", "Telegram bizdan 0,01 $ oladi. Yangi narx keyingi koddan ishlaydi."], ["basic_daily", "Tasdiqlanmagan hisob, kuniga", "ta", "Soatiga yarmi, oyiga 5 barobari. Bitta qurilmadan ochilgan hisoblar shu limitni boʻlishadi."], ["hourly_limit", "Tasdiqlangan hisob, soatiga", "ta", "Kalit oʻgʻirlansa ham balans bir zumda tugamaydi."], ["daily_limit", "Tasdiqlangan hisob, kuniga", "ta", "Ayrim odamga koʻprogʻini uning sahifasida berasiz: soatlik va oylik ham shunga mos oʻsadi."], ["monthly_limit", "Tasdiqlangan hisob, oyiga", "ta", "Oy boshida yangilanadi."], ["welcome_bonus", "Tanishuv sovgʻasi", "soʻm", "Hisob birinchi marta tasdiqlanganda balansga tushadi. 0 boʻlsa, berilmaydi."]];
export default function Settings() {
  const { data: d, error, reload } = useGet<Conf>("/admin/settings"), [f, setF] = useState<Conf | null>(null), [e, setE] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  useEffect(() => { if (d) setF((x) => x ?? d); }, [d]);
  if (!f || !d) return <><Head title="Sozlamalar" /><Plane>{error ? <Fail e={error} retry={reload} title="Sozlamalar ochilmadi" /> : <Wait k="form" />}</Plane></>;
  const dirty = JSON.stringify(f) !== JSON.stringify(d), save = async () => { if (busy || !dirty) return; setBusy(true); try { const r = await put<Conf>("/admin/settings", f); setF(r); setE({}); await reload(); stale("/admin/audit"); void refreshMe(); toast("Sozlamalar saqlandi"); } catch (x) { const q = x as ApiErr; setE({ [q.field || "top"]: q.message }); } setBusy(false); };
  return <><Head title="Sozlamalar" p="Narx, limit va kirish qoidalari." /><Plane><form className="ad-set" noValidate onSubmit={(x) => { x.preventDefault(); void save(); }}><Sec h="Narx va limit"><div className="stack stack-6">{N.map(([k, l, u, h]) => <Field key={k} label={l} suf={u} hint={h} err={e[k]} inputMode="numeric" value={num(f[k])} onChange={(x) => { setF({ ...f, [k]: Number(x.target.value.replace(/\D/g, "").slice(0, 7)) }); setE({}); }} />)}</div></Sec>
    <Sec h="Ruxsatlar"><Switch label="Jonli yuborish uchun tasdiqlash kerak" small="Oʻchirilsa, tasdiqlanmagan hisob ham kichik limit bilan yuboradi." on={f.require_verify} set={(v) => setF({ ...f, require_verify: v })} /><Switch label="Yangi hisob ochish mumkin" small="Oʻchirilsa, faqat bor hisoblar kira oladi." on={f.signup_open} set={(v) => setF({ ...f, signup_open: v })} /><Switch label="Faqat Oʻzbekistondan kirish" small="Chet eldan yoki chet el VPN bilan sayt ochilmaydi. API kalit bilan ishlaydigan serverlarga taʼsir qilmaydi." on={f.only_uz} set={(v) => setF({ ...f, only_uz: v })} /></Sec>
    {e.top && <p className="field-e" role="alert">{e.top}</p>}<div className="row"><B k="btn-gold" type="submit" busy={busy} disabled={!dirty}>Saqlash</B>{dirty && <B k="btn-quiet" onClick={() => { setF(d); setE({}); }}>Bekor qilish</B>}</div></form></Plane></>;
}
