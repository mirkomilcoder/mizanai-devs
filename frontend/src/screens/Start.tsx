import { useEffect, useRef, useState } from "react";
import { LOGO, MOTION } from "../brand";
import { post, stale } from "../lib/api";
import { phone } from "../lib/format";
import { refreshMe } from "../lib/me";
import { go, link } from "../lib/router";
import { setState, useMe, useStore } from "../lib/store";
import { Code, code } from "../ui/code";
import { B, Field, Ic, Tel } from "../ui/kit";
import { copy } from "../ui/layers";
import { Bubble, final, Phone, tickOf, Track, useGate } from "../ui/message";
import { Steps } from "./Home";
import { doneT, useSend } from "./Telegram";

/** Birinchi qadamlar: kalit, kod, birinchi xabar. Tasdiqlanmagan hisob test rejimida o'tadi. */
export default function Start() {
  const me = useMe(), theme = useStore((s) => s.theme), gate = useGate(), mode = useStore((s) => s.mode), [step, setStep] = useState(1), [key, setKey] = useState(""), [saved, setSaved] = useState(false), box = useRef<HTMLDivElement>(null), s = useSend(me.user.phone), sent = s.sent, done = !!sent && final(sent.status), m = gate ? "test" : mode;
  useEffect(() => { if (gate && mode === "live") setState({ mode: "test" }); }, [gate, mode]);
  useEffect(() => { MOTION.swap(box.current); if (innerWidth < 768) scrollTo(0, 0); }, [step]);
  const make = async () => { const r = await post<{ key: string }>("/panel/keys", { name: m === "test" ? "Birinchi test kaliti" : "Birinchi kalit", mode: m }); setKey(r.key); stale("/panel/keys"); void refreshMe(); };
  const act = (t: string, f: () => unknown, ic?: string) => <><B k="btn-gold btn-lg only-desk" busy={s.busy} onClick={f as never}>{ic && <Ic n={ic} />}{t}</B></>;
  const main: [string, () => unknown, string?] = step === 1 ? (key ? (saved ? ["Davom etish", () => setStep(2)] : ["Kalitni nusxalash", async () => { if (await copy(key, null, "Kalit nusxalandi")) setSaved(true); }, "copy"]) : ["Kalit yaratish", make]) : step === 2 ? ["Davom etish", () => setStep(3)] : sent ? ["Bosh sahifaga oʻtish", () => go("/")] : ["Kod yuborish", () => s.send()];
  const c = code("/telegram/send", { to: `+${me.user.phone.replace(/\D/g, "")}`, code: "482913" });
  if (key) { c.curl = `export MIZAN_KEY="${key}"\n\n${c.curl}`; c.python = `# Terminalda: export MIZAN_KEY="${key}"\n${c.python}`; c.node = `// Terminalda: export MIZAN_KEY="${key}"\n${c.node}`; c.php = c.php.replace("<?php\n", `<?php\n// Terminalda: export MIZAN_KEY="${key}"\n`); }
  const h = step === 1 ? ["Kalit oling", key ? "Kalit faqat hozir toʻliq koʻrinadi. Nusxalab, xavfsiz joyga saqlang." : "Kalit dasturingizni taniydi."] : step === 2 ? ["Kodni nusxalang", key ? "Terminalga yoki dasturingizga qoʻying. Kalit va raqam tayyor yozilgan." : "MIZAN_KEY oʻrniga kalitingizni qoʻying."] : sent ? [done ? (sent.status === "failed" ? "Kod yetmadi" : m === "test" ? "Hammasi ishladi" : "Kod Telegramingizga yetdi") : "Kod yoʻlda", `${phone(sent.to)}, ${doneT(sent).toLowerCase()}`] : ["Birinchi kod", m === "test" ? "Test rejimida sinaymiz: kod haqiqatda ketmaydi, pul yechilmaydi." : "Oʻzingizga yuborib koʻring."];
  return <div className="a-on"><header className="a-top"><a className="a-logo" {...link("/")} aria-label="MIZAN Devs, bosh sahifa" dangerouslySetInnerHTML={{ __html: LOGO.lockup({ size: "nav", theme }) }} /><B k="btn-quiet" onClick={() => go("/")}>Keyin qilaman</B></header>
    <main className="a-onm"><div className="a-col a-onh"><h1>Boshlaymiz</h1><p>Uch qadamda birinchi kod.</p></div><div className="plane"><div className="a-col a-onp"><Steps n={sent && done ? 4 : step} /><div className="a-body" ref={box} aria-live="polite">
      <section className={`a-step a-s${step}`}><div className="a-l"><h2>{h[0]}</h2><p>{h[1]}</p>
        {step === 1 && !key && me.projects.some((p) => p.keys > 0) && <button type="button" className="link a-link" onClick={() => setStep(2)}>Kalitim bor</button>}
        {step === 2 && <button type="button" className="link a-link" onClick={() => setStep(1)}>Kalitga qaytish</button>}
        {step === 3 && (sent ? <div className="a-tl"><Track m={sent} />{act(...main)}</div> : <form className="form a-form" noValidate onSubmit={(e) => { e.preventDefault(); void s.send(); }}><Tel label="Telefon raqami" v={s.to} set={s.setTo} err={s.bad.to} /><Field label="Kod" inputMode="numeric" value={s.c} err={s.bad.code || s.bad.top} onChange={(e) => s.setC(e.target.value)} /><div>{act(...main)}</div></form>)}</div>
        <div className="a-r">{step === 1 ? <div className="a-card"><p className="a-lab">{key ? "Sizning kalitingiz" : "Kalit shunday koʻrinadi"}</p><div className={`key${key ? "" : " a-ghost"}`}><code>{key || `mz_${m}_••••••••••••••••`}</code></div>{act(...main)}</div>
          : step === 2 ? <><Code c={c} />{act(...main)}</> : <div className="a-dev2"><Phone>{sent ? <><Bubble code={sent.code} at={sent.created_at} tick={tickOf(sent)} /></> : <><Bubble code={s.c} at={new Date()} draft /><div className="b-stat"><span className="st">Qoralama</span></div></>}</Phone></div>}</div></section>
    </div></div></div></main><div className="act-bar"><B k="btn-gold btn-lg" busy={s.busy} onClick={main[1] as never}>{main[2] && <Ic n={main[2]} />}{main[0]}</B></div></div>;
}
