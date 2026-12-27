import { useId, useState } from "react";
import { sendFile } from "../lib/api";
import type { FileT } from "../lib/types";
import { Ic } from "./kit";

export const ACCEPT = "image/*,.pdf,.txt,.log,.json,.csv", MAX = 5 * 1024 * 1024;
export const sizeOf = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

/** Rasm brauzerda qaytadan chiziladi: ichiga yashirilgan har narsa va joylashuv maʼlumoti yoʻqoladi, sekin internetda ham tez ketadi. */
export async function redraw(f: File): Promise<Blob> {
  const src = URL.createObjectURL(f);
  try {
    const im = new Image(); im.src = src; await im.decode();
    const k = Math.min(1, 1800 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    for (const q of [0.82, 0.6, 0.4]) { const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q)); if (b && (b.size < 950_000 || q === 0.4)) return b; }
    throw new Error();
  } finally { URL.revokeObjectURL(src); }
}
export const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = no; r.readAsDataURL(b); });

async function upload(f: File): Promise<FileT> {
  const text = /\.(txt|log|json|csv)$/i.test(f.name), pdf = isPdf(f); let b: Blob = f;
  if (!text && !pdf) { if (!f.type.startsWith("image/") || f.type === "image/svg+xml") throw new Error("Bu turdagi fayl qabul qilinmaydi. Rasm, PDF, TXT, LOG, JSON yoki CSV yuboring."); try { b = await redraw(f); } catch { throw new Error("Rasm ochilmadi. Skrinshot qilib yuboring."); } }
  if (b.size > MAX) throw new Error("Fayl 5 MB dan katta boʻlmasin.");
  return sendFile<FileT>("/panel/files", f.name, b);
}

/** Fayl biriktirish: tanlanishi bilan yuklanadi, 3 tagacha */
export function Attach({ v, set, label = "Fayl biriktirish", hint, err, onBusy }: { v: FileT[]; set: (f: (x: FileT[]) => FileT[]) => void; label?: string; hint?: string; err?: string; onBusy?: (b: boolean) => void }) {
  const id = useId(), [busy, setBusy] = useState(false), [e, setE] = useState(""), bad = err || e;
  const add = async (l: FileList | null) => {
    const fs = [...(l ?? [])]; if (!fs.length || busy) return; setE(""); setBusy(true); onBusy?.(true);
    if (v.length + fs.length > 3) setE("Koʻpi bilan 3 ta fayl.");
    for (const f of fs.slice(0, 3 - v.length)) try { const r = await upload(f); set((x) => [...x, r]); } catch (x) { setE(`${f.name}: ${(x as Error).message}`); }
    setBusy(false); onBusy?.(false);
  };
  return <div className={`field ${bad ? "is-bad" : ""}`}><input id={id} className="vh" type="file" multiple accept={ACCEPT} disabled={busy || v.length >= 3} onChange={(x) => { void add(x.target.files); x.target.value = ""; }} />
    {v.length > 0 && <ul className="at-l">{v.map((f) => <li key={f.id}><Ic n="docs" /><span className="clip">{f.name}</span><span className="t-caption t-2">{sizeOf(f.size)}</span><button type="button" className="btn btn-quiet btn-icon btn-sm" aria-label={`${f.name}: olib tashlash`} onClick={() => set((x) => x.filter((y) => y.id !== f.id))}><Ic n="x" /></button></li>)}</ul>}
    {v.length < 3 && <label htmlFor={id} className="at-b"><Ic n="plus" />{busy ? "Yuklanmoqda" : label}</label>}
    {bad ? <p className="field-e" role="alert">{bad}</p> : <p className="field-h">{hint ?? "Rasm, PDF, TXT, LOG, JSON, CSV. 3 tagacha, har biri 5 MB gacha."}</p>}</div>;
}
