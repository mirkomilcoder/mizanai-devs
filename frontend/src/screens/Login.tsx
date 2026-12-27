import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LOGO, MOTION, MZ } from "../brand";
import { get, post, type ApiErr } from "../lib/api";
import { nice, telErr } from "../lib/format";
import { signedIn } from "../lib/me";
import { go } from "../lib/router";
import { getState } from "../lib/store";
import { B, Field, Html, Pass, Seg, Tel } from "../ui/kit";
import { PURPOSE } from "../lib/texts";

export const pwErr = (p: string) => (!p ? "Parol yarating." : p.length < 8 ? `Parol kamida 8 ta belgi, yana ${8 - p.length} ta kerak.` : !/\p{L}/u.test(p) || !/\d/.test(p) ? "Parolda kamida bitta harf va bitta raqam boʻlsin." : "");
export const Meter = ({ p }: { p: string }) => <div className="f-meter" data-lv={!p ? 0 : p.length >= 12 && /[^\p{L}\d]/u.test(p) ? 3 : !pwErr(p) ? 2 : 1} aria-hidden="true"><i /><i /><i /></div>;
type Cfg = { codes: boolean; via: "sms" | "telegram"; signup_open: boolean };
type Step = "tel" | "code" | "pw" | "me";
const NAMES: Record<Step, string> = { tel: "Telefon raqami", code: "Tasdiqlash kodi", pw: "Parol", me: "Oʻzingiz haqingizda" };

/** Kirish sahnasi: lenta va ufq. Ekrandan chiqilganda to'xtaydi. */
function Scene() {
  const r = useRef<HTMLDivElement>(null);
  useEffect(() => { const s = document.createElement("div"); s.className = "a-scene"; r.current!.prepend(s); const a = MOTION.intro(s); return () => { a?.destroy?.(); s.remove(); }; }, []);
  return <div ref={r} className="a-scene-box" />;
}

export default function Login() {
  const [cfg, setCfg] = useState<Cfg | null>(null), [flow, setFlow] = useState<"in" | "up" | "re">("in"), [step, setStep] = useState<Step>("tel");
  const [f, setF] = useState({ tel: "", pw: "", pw2: "", code: "", id: "", name: "", surname: "", age: "", purpose: "", other: "" }), [bad, setBad] = useState<Record<string, string>>({}), [top, setTop] = useState(() => getState().wall);
  const [busy, setBusy] = useState(false), [show, setShow] = useState(false), [left, setLeft] = useState(0), box = useRef<HTMLDivElement>(null), first = useRef(true);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setTop(""); setBad((b) => (b[k] ? { ...b, [k]: "" } : b)); };
  const steps: Step[] = cfg?.codes ? ["tel", "code", "pw", "me"] : ["tel", "pw", "me"];
  useEffect(() => { document.title = "Kirish: MIZAN Devs"; let on = true, t = 0; const ask = () => get<Cfg>("/auth/config").then((c) => on && setCfg(c), () => { if (on) t = window.setTimeout(ask, 3000); }); void ask(); return () => { on = false; clearTimeout(t); }; }, []);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  useLayoutEffect(() => {
    if (!first.current) MOTION.swap(box.current);
    if (matchMedia("(pointer:fine)").matches || !first.current) box.current?.querySelector<HTMLInputElement>("form input")?.focus({ preventScroll: true });
    first.current = false;
  }, [flow, step]);
  const start = (k: typeof flow) => { setFlow(k); setStep("tel"); setBad({}); setTop(""); setF((x) => ({ ...x, pw: "", pw2: "", code: "", id: "" })); };
  const fail = (b: Record<string, string>) => { setBad(b); requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>(".is-bad input")?.focus()); };
  const map: Record<string, string> = { phone: "tel", password: "pw", code: "code", name: "name", surname: "surname", age: "age", purpose: "purpose" };
  const err = (e: ApiErr) => { const k = map[e.field]; if (!k) return setTop(e.message); if (k === "tel" && flow === "up") setStep("tel"); fail({ [k]: e.message }); };
  const run = async (g: () => Promise<unknown>) => { if (busy) return; setBusy(true); setTop(""); try { await g(); } catch (e) { err(e as ApiErr); } finally { setBusy(false); } };
  const enter = async (to: string) => { await signedIn(); if (to !== "keep" || location.pathname === "/kirish") go(to === "keep" ? "/" : to, { replace: true }); };
  const ask = async () => { const r = await post<{ id: string }>("/auth/code", { phone: f.tel, purpose: flow === "re" ? "reset" : "signup" }); setF((x) => ({ ...x, id: r.id, code: "" })); setLeft(59); setStep("code"); };

  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy) return; const t = telErr(f.tel);
    if (flow === "in") { if (t || !f.pw) return fail({ tel: t, pw: t ? "" : "Parolni yozing." }); return void run(async () => { await post("/auth/login", { phone: f.tel, password: f.pw }); await enter("keep"); }); }
    if (step === "tel") { if (t) return fail({ tel: t }); return void run(async () => { if (cfg?.codes) await ask(); else setStep("pw"); }); }
    if (step === "code") { if (!/^\d{6}$/.test(f.code)) return fail({ code: "6 xonali kodni toʻliq yozing." }); return void run(async () => { await post("/auth/code/check", { id: f.id, code: f.code }); setStep("pw"); }); }
    if (step === "pw") {
      const p = pwErr(f.pw), p2 = f.pw !== f.pw2 ? "Parollar bir xil emas." : ""; if (p || p2) return fail({ pw: p, pw2: p ? "" : p2 });
      if (flow === "up") return setStep("me");
      return void run(async () => { await post("/auth/reset", { phone: f.tel, password: f.pw, code_id: f.id }); await enter("/"); });
    }
    const a = Number(f.age), why = f.purpose === "Boshqa" ? f.other.trim() : f.purpose, b = { name: f.name.trim().length < 2 ? "Ismingizni yozing." : "", surname: f.surname.trim().length < 2 ? "Familiyangizni yozing." : "", age: !a ? "Yoshingizni yozing." : a < 16 ? "16 yoshdan boshlab mumkin." : a > 100 ? "Yoshni tekshiring." : "", purpose: !f.purpose ? "Bittasini tanlang." : why.length < 2 ? "Qisqacha yozing." : "" };
    if (Object.values(b).some(Boolean)) return fail(b);
    void run(async () => { await post("/auth/signup", { phone: f.tel, password: f.pw, name: f.name.trim(), surname: f.surname.trim(), age: a, purpose: why, code_id: f.id }); await enter("/boshlash"); });
  };
  const tel = <Tel label="Telefon raqami" lg v={f.tel} set={set("tel")} err={bad.tel} name="phone" />;
  const pw = (label: string, ac: string, extra?: ReactNode) => <Pass label={label} extra={extra} lg name="password" show={show} setShow={setShow} value={f.pw} autoComplete={ac} err={bad.pw} onChange={(e) => set("pw")(e.target.value)} />;
  const btn = (children: ReactNode) => <B k="btn-gold btn-lg btn-block" type="submit" busy={busy}>{children}</B>;
  const n = steps.indexOf(step), closed = cfg && !cfg.signup_open;
  const tabs = <Seg c="seg-block f-tabs" label="Kirish yoki hisob ochish" v={flow} set={start} items={[["in", "Kirish"], ["up", "Hisob ochish"]]} />;
  const bar = <><ol className="f-steps" style={{ gridTemplateColumns: `repeat(${steps.length},1fr)` }} aria-label={`Hisob ochish: ${n + 1}-qadam, jami ${steps.length}`}>{steps.map((s, i) => <li key={s} className={i < n ? "is-done" : i === n ? "is-on" : ""} aria-current={i === n ? "step" : undefined}><span className="vh">{NAMES[s]}</span></li>)}</ol>
    <p className="f-sh">{n > 0 && <button type="button" className="f-prev" aria-label="Oldingi qadam" onClick={() => setStep(step === "me" ? "pw" : "tel")} />}<span>{NAMES[step]}</span><span className="t-micro t-3">{n + 1} / {steps.length}</span></p></>;

  let body: ReactNode;
  if (flow === "re" && cfg && !cfg.codes) body = <div className="f-head"><button type="button" className="back" onClick={() => start("in")}>Kirish</button><h2>Parolni tiklash</h2><p className="t-2">Kod yuborish hali yoqilmagan, shuning uchun parolni MIZAN jamoasi tiklab beradi. Ularga hisobingiz ochilgan raqamdan yozing: vaqtinchalik parol olasiz, uni Profilda almashtirasiz.</p></div>;
  else if (flow === "in") body = <>{tabs}<form className="f-form" noValidate onSubmit={submit}>{top && <p className="a-err" role="alert"><span>{top}</span></p>}{tel}{pw("Parol", "current-password", <button type="button" className="link t-2" onClick={() => start("re")}>Parolni unutdim</button>)}{btn("Kirish")}</form></>;
  else if (flow === "up" && closed) body = <>{tabs}<p className="t-2">Hozircha yangi hisob ochish yopiq. Birozdan keyin qayta kiring.</p></>;
  else body = <>{flow === "re" ? <div className="f-head"><button type="button" className="back" onClick={() => start("in")}>Kirish</button><h2>Parolni tiklash</h2>{step === "tel" && <p className="t-2">{cfg?.via === "sms" ? "Raqamingizga SMS kod yuboramiz." : "Raqamingizning Telegramiga kod yuboramiz."}</p>}</div> : <>{step === "tel" && tabs}{bar}</>}
    <form className="f-form" noValidate onSubmit={submit} data-form={step}>{top && <p className="a-err" role="alert"><span>{top}</span></p>}
      {step === "tel" ? <>{tel}{btn(cfg?.codes ? "Kod olish" : "Davom etish")}</>
        : step === "code" ? <><div className="f-sent"><p>Kod <b className="num">+998 {nice(f.tel)}</b> {cfg?.via === "sms" ? "raqamiga SMS qilib yuborildi" : "raqamining Telegramiga yuborildi"}</p><button type="button" className="link" onClick={() => setStep("tel")}>Raqamni oʻzgartirish</button></div>
          <Field label="6 xonali kod" lg inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={f.code} err={bad.code} c="f-otpf" onChange={(e) => set("code")(e.target.value.replace(/\D/g, ""))} />{btn("Tasdiqlash")}
          <B k="btn-quiet btn-block" disabled={left > 0} onClick={() => run(ask)}>{left > 0 ? `Kodni qayta yuborish 0:${String(left).padStart(2, "0")}` : "Kodni qayta yuborish"}</B></>
          : step === "pw" ? <>{pw(flow === "re" ? "Yangi parol" : "Parol yarating", "new-password")}<Meter p={f.pw} /><p className="field-h f-pwh">Kamida 8 ta belgi, bitta harf va bitta raqam.</p>
            <Pass label="Parolni takrorlang" lg show={show} setShow={setShow} value={f.pw2} autoComplete="new-password" err={bad.pw2} onChange={(e) => set("pw2")(e.target.value)} />{btn(flow === "re" ? "Parolni saqlash va kirish" : "Davom etish")}</>
            : <><div className="f-two"><Field label="Ism" value={f.name} maxLength={60} autoComplete="given-name" err={bad.name} onChange={(e) => set("name")(e.target.value)} /><Field label="Familiya" value={f.surname} maxLength={60} autoComplete="family-name" err={bad.surname} onChange={(e) => set("surname")(e.target.value)} /></div>
              <Field label="Yoshingiz" c="f-age" inputMode="numeric" maxLength={3} suf="yosh" value={f.age} err={bad.age} onChange={(e) => set("age")(e.target.value.replace(/\D/g, ""))} />
              <fieldset className={`field ${bad.purpose ? "is-bad" : ""}`}><legend className="field-l">Bizga nima uchun kirdingiz</legend><div className="chips f-why">{PURPOSE.map((p) => <button key={p} type="button" className="chip" aria-pressed={f.purpose === p} onClick={() => set("purpose")(p)}>{p}</button>)}</div>
                {f.purpose === "Boshqa" && <div className="control f-other"><input aria-label="Maqsadingiz" placeholder="Qisqacha yozing" maxLength={80} value={f.other} onChange={(e) => { set("other")(e.target.value); setBad((b) => ({ ...b, purpose: "" })); }} /></div>}{bad.purpose && <p className="field-e" role="alert">{bad.purpose}</p>}</fieldset>{btn("Hisobni ochish")}<p className="t-caption t-2 f-rules">Hisob ochib, <a className="link" href="/qoidalar.html" target="_blank" rel="noopener">foydalanish qoidalari</a>ga rozilik berasiz.</p></>}
    </form></>;
  return <main className="a-in"><Scene /><div className="a-inb f-inb"><h1 className="a-h"><span className="a-word" role="img" aria-label="MIZAN Devs"><Html c="a-w1" h={MZ.wordSVG()} /><Html c="a-w2" h={LOGO.devsSVG()} /></span></h1><p className="a-line">Tasdiqlash kodlari Telegram orqali, bitta kalit bilan</p><div className="f-box" ref={box}>{body}</div></div></main>;
}
