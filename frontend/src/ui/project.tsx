import { useState, type FormEvent } from "react";
import { post, put, type ApiErr } from "../lib/api";
import { refreshMe } from "../lib/me";
import { go } from "../lib/router";
import { setState, useMe } from "../lib/store";
import type { ProjectT } from "../lib/types";
import { Area, B, CloseBtn, Dialog, Field } from "./kit";
import { toast } from "./layers";

/** Yangi loyiha yoki borini tahrirlash. Tavsif jonli yuborishdan oldin shart: kim nima uchun yuborayotgani maʼlum boʻlsin. */
export function ProjectDialog({ p, onClose }: { p?: ProjectT; onClose: () => void }) {
  const me = useMe(), [f, setF] = useState({ name: p?.name ?? "", about: p?.about ?? "", link: p?.link ?? "" }), [e, setE] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setE((x) => ({ ...x, [k]: "" })); };
  const save = async (ev: FormEvent) => {
    ev.preventDefault(); if (busy) return; const b = { name: f.name.trim(), about: f.about.trim(), link: f.link.trim() }, bad = { name: b.name.length < 2 ? "Loyiha nomini yozing." : "", about: b.about.length < 10 ? "Bir gapda yozing, kamida 10 ta belgi." : "" };
    if (bad.name || bad.about) return setE(bad);
    setBusy(true);
    try {
      if (p) { await put("/panel/project", b); await refreshMe(); onClose(); toast("Saqlandi"); }
      else { const r = await post<{ id: number }>("/panel/projects", b); await refreshMe(); setState({ project: r.id }); onClose(); go("/"); toast(`“${b.name}” loyihasi yaratildi`); }
    } catch (x) { const q = x as ApiErr; setE({ [q.field || "name"]: q.message }); setBusy(false); }
  };
  const full = !p && me.user.role !== "admin" && me.projects.length >= me.project_max;
  if (full) return <Dialog label="Yangi loyiha" onClose={onClose}><h2>Loyihalar limiti toʻldi</h2><p>Hisobingizga {me.project_max} ta loyiha ochiladi. Tasdiqlangan shaxsga {me.levels[1].projects}, YATT ga {me.levels[2].projects}, MChJ ga {me.levels[3].projects} ta.</p><div className="dialog-f"><CloseBtn /><B k="btn-gold" onClick={() => { onClose(); go("/profil?b=tasdiq"); }}>Koʻpaytirish</B></div></Dialog>;
  return <Dialog label={p ? "Loyiha" : "Yangi loyiha"} onClose={onClose} focus={p && !p.about ? "textarea" : "input"}><h2>{p ? "Loyiha" : "Yangi loyiha"}</h2><p>{p ? "Jonli kod yuborish uchun loyiha nima qilishini yozing." : "Har loyihaning oʻz kalitlari, tarixi va webhook manzili boʻladi. Balans va kod limiti hamma loyihaga umumiy."}</p>
    <form className="stack np-form" noValidate onSubmit={(x) => void save(x)}><Field label="Loyiha nomi" value={f.name} maxLength={50} placeholder="Masalan, Doʻkon boti" err={e.name} onChange={(x) => set("name")(x.target.value)} />
      <Area label="Nima qiladi" rows={3} max={300} ph="Masalan: onlayn doʻkon, mijoz kirganda kod yuboramiz" value={f.about} err={e.about} onChange={set("about")} />
      <Field label="Sayt, bot yoki ilova havolasi (boʻlsa)" value={f.link} maxLength={200} placeholder="dokon.uz" inputMode="url" autoCapitalize="none" err={e.link} onChange={(x) => set("link")(x.target.value)} />
      <div className="dialog-f"><CloseBtn>Bekor qilish</CloseBtn><B k="btn-gold" type="submit" busy={busy}>{p ? "Saqlash" : "Loyihani yaratish"}</B></div></form></Dialog>;
}
