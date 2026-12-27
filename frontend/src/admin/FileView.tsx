import { useEffect, useRef, useState } from "react";
import { getBytes } from "../lib/api";
import type { FileT } from "../lib/types";
import { sizeOf } from "../ui/files";
import { CloseBtn, Drawer, Ic, Wait } from "../ui/kit";

/** PDF sahifalari rasm qilib chiziladi: fayl ichidagi skript, havola va biriktirmalar ishlamaydi, brauzerning PDF dasturi ham ochilmaydi. */
export function Pdf({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null), [st, setSt] = useState("wait");
  useEffect(() => {
    let on = true, kill = () => {};
    void (async () => {
      try {
        const [lib, w, data] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.min.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"), getBytes(src)]); if (!on) return;
        lib.GlobalWorkerOptions.workerSrc = w.default;
        const task = lib.getDocument({ data, enableXfa: false, useSystemFonts: true, maxImageSize: 40_000_000 }); kill = () => void task.destroy();
        const d = await task.promise, W = Math.min(1600, (box.current?.clientWidth || 360) * Math.min(3, devicePixelRatio * 1.5));
        for (let i = 1; i <= Math.min(20, d.numPages) && on; i++) {
          const p = await d.getPage(i), v = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: Math.min(W / v.width, 4000 / v.height) }), c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
          await p.render({ canvas: c, viewport: vp, annotationMode: lib.AnnotationMode.DISABLE }).promise; if (!on) return;
          c.setAttribute("role", "img"); c.setAttribute("aria-label", `${i}-sahifa, jami ${d.numPages}`); box.current?.append(c); setSt(d.numPages > 20 ? "Faqat birinchi 20 sahifa koʻrsatildi." : "");
        }
      } catch { if (on) setSt("PDF ochilmadi. Fayl buzilgan yoki parol qoʻyilgan boʻlishi mumkin."); }
    })();
    return () => { on = false; kill(); };
  }, [src]);
  return <>{st === "wait" ? <Wait k="list" /> : st && <p className="t-2">{st}</p>}<div ref={box} className="fv-pdf" /></>;
}
function Text({ src, name }: { src: string; name: string }) {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => { let on = true; getBytes(src).then((b) => { if (!on) return; let x = new TextDecoder().decode(b.slice(0, 300_000)); if (/\.json$/i.test(name) && b.length < 300_000) try { x = JSON.stringify(JSON.parse(x), null, 2); } catch { /* borligicha */ } setT(x + (b.length > 300_000 ? "\n… davomi koʻrsatilmadi" : "")); }, () => on && setT("Fayl ochilmadi.")); return () => { on = false; }; }, [src, name]);
  return t === null ? <Wait k="list" /> : <pre className="fv-text" tabIndex={0}>{t}</pre>;
}
/** Foydalanuvchi yuborgan fayllar. Kompyuterga yuklanmaydi, faqat shu oynada koʻrinadi. */
export function Files({ l }: { l: FileT[] }) {
  const [f, setF] = useState<FileT | null>(null), src = f ? `/admin/files/${f.id}` : "";
  if (!l.length) return null;
  return <><div className="list ad-list">{l.map((x) => <button key={x.id} type="button" className="li li-go" onClick={() => setF(x)}><Ic n="docs" /><span className="li-t"><b className="clip">{x.name}</b><span>{{ image: "Rasm", pdf: "PDF", text: "Matn" }[x.kind]}, {sizeOf(x.size)}</span></span></button>)}</div>
    {f && <Drawer c="fv" title={<span className="clip">{f.name}</span>} sub="Xavfsiz koʻrinish, fayl kompyuteringizga tushmaydi" onClose={() => setF(null)} foot={<CloseBtn />}>{f.kind === "image" ? <a className="tp-img" href={"/api" + src} target="_blank" rel="noopener" aria-label="Katta ochish"><img src={"/api" + src} alt={f.name} /></a> : f.kind === "pdf" ? <Pdf src={src} /> : <Text src={src} name={f.name} />}</Drawer>}</>;
}
