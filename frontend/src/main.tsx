import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/ui.css";
import "./styles/motion.css";
import "./styles/shell.css";
import "./styles/a.css";
import "./styles/b.css";
import "./styles/c.css";
import "./styles/d.css";
import "./styles/e.css";
import "./styles/f.css";
import "./styles/app.css";
import "./brand";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { paint } from "./lib/store";

// Yangi versiya chiqqanda ochiq qolgan sahifa eski bo'lakni topolmaydi: bir marta yangilanadi
addEventListener("vite:preloadError", (e) => {
  const k = "dv.reload", t = Number(sessionStorage.getItem(k) || 0);
  if (Date.now() - t > 30000) { e.preventDefault(); sessionStorage.setItem(k, String(Date.now())); location.reload(); }
});
const root = document.documentElement;
addEventListener("focusin", (e) => { const t = e.target as HTMLElement; root.classList.toggle("is-typing", innerWidth < 768 && /INPUT|TEXTAREA/.test(t.tagName) && !/checkbox|radio|button/.test((t as HTMLInputElement).type)); });
addEventListener("focusout", () => setTimeout(() => { if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "")) root.classList.remove("is-typing"); }, 60));
// telefonda klaviatura ochiq turganda pastdagi tugma joyidan siljib, bosish yo'qolmasin
document.addEventListener("mousedown", (e) => { if ((e.target as Element).closest?.(".act-bar .btn")) e.preventDefault(); });

paint();
createRoot(document.getElementById("root")!).render(<App />);
