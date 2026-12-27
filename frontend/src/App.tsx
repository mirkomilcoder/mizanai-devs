import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";
import { CURVE, MOTION } from "./brand";
import { call, type ApiErr } from "./lib/api";
import { refreshMe } from "./lib/me";
import { go, useRoute } from "./lib/router";
import { getState, setState, useStore } from "./lib/store";
import { Shell } from "./Shell";
import { B, Fail, Head, Html, Plane, Wait } from "./ui/kit";
import { toast } from "./ui/layers";

type Mod = Promise<{ default: ComponentType }>;
const make = (title: string, load: () => Mod, o: { bare?: boolean; admin?: boolean } = {}) => ({ title, load, C: lazy(load), ...o });
const tg = () => import("./screens/Telegram");
export const ROUTES: Record<string, ReturnType<typeof make>> = {
  "/": make("Bosh sahifa", () => import("./screens/Home")),
  "/boshlash": make("Boshlaymiz", () => import("./screens/Start"), { bare: true }),
  "/telegram": make("Telegram: yuborish", () => tg().then((m) => ({ default: m.Send }))),
  "/telegram/tarix": make("Telegram: tarix", () => tg().then((m) => ({ default: m.History }))),
  "/telegram/statistika": make("Telegram: statistika", () => tg().then((m) => ({ default: m.Statistics }))),
  "/kalitlar": make("API kalitlar", () => import("./screens/Keys")),
  "/webhook": make("Webhook", () => import("./screens/Webhook")),
  "/loglar": make("Loglar", () => import("./screens/Logs")),
  "/hujjatlar": make("Hujjatlar", () => import("./screens/Docs")),
  "/balans": make("Balans", () => import("./screens/Balance")),
  "/profil": make("Profil", () => import("./screens/Profile")),
  "/yordam": make("Yordam", () => import("./screens/Help")),
  "/xizmatlar": make("Xizmatlar", () => import("./screens/Services")),
  "/admin": make("Admin: umumiy", () => import("./admin/Overview"), { admin: true }),
  "/admin/foydalanuvchilar": make("Admin: foydalanuvchilar", () => import("./admin/Users"), { admin: true }),
  "/admin/xabarlar": make("Admin: xabarlar", () => import("./admin/Messages"), { admin: true }),
  "/admin/tolovlar": make("Admin: toʻlovlar", () => import("./admin/Payments"), { admin: true }),
  "/admin/murojaatlar": make("Admin: murojaatlar", () => import("./admin/Tickets"), { admin: true }),
  "/admin/xavfsizlik": make("Admin: xavfsizlik", () => import("./admin/Security"), { admin: true }),
  "/admin/sozlamalar": make("Admin: sozlamalar", () => import("./admin/Settings"), { admin: true }),
  "/admin/jurnal": make("Admin: jurnal", () => import("./admin/Audit"), { admin: true }),
};
const Login = lazy(() => import("./screens/Login"));

class Guard extends Component<{ children: ReactNode; k: string }, { e: boolean; k: string }> {
  state = { e: false, k: this.props.k };
  static getDerivedStateFromError() { return { e: true }; }
  static getDerivedStateFromProps(p: { k: string }, s: { e: boolean; k: string }) { return p.k !== s.k ? { e: false, k: p.k } : null; }
  render() { return this.state.e ? <Plane><Fail retry={() => location.reload()} /></Plane> : this.props.children; }
}

const Lost = () => <><Head title="Sahifa topilmadi" p="Manzil oʻzgargan yoki notoʻgʻri yozilgan." /><Plane><B k="btn-gold" onClick={() => go("/")}>Bosh sahifaga oʻtish</B></Plane></>;
const Boot = () => <div className="boot"><Html h={CURVE.loader()} /></div>;

function Screen({ path }: { path: string }) {
  const r = ROUTES[path], box = useRef<HTMLDivElement>(null), first = useRef(true), role = useStore((s) => s.me?.user.role);
  const ok = r && (!r.admin || role === "admin");
  useLayoutEffect(() => {
    document.title = `${ok ? r.title : "Topilmadi"}: MIZAN Devs`;
    if (first.current) { first.current = false; return; }
    MOTION.swap(box.current);
    if (matchMedia("(pointer:fine)").matches) requestAnimationFrame(() => { const h = box.current?.querySelector("h1"); if (h && !box.current!.contains(document.activeElement)) { h.tabIndex = -1; h.style.outline = "none"; h.focus({ preventScroll: true }); } });
  }, [path, ok, r]);
  return <div className="scr" ref={box}><Guard k={path}>{ok ? <Suspense fallback={<Plane><Wait /></Plane>}><r.C key={path} /></Suspense> : <Lost />}</Guard></div>;
}

if (getState().auth === "wait") void ROUTES[location.pathname]?.load().catch(() => {}); // sahifa kodi hisob javobini kutmaydi

export function App() {
  const auth = useStore((s) => s.auth), project = useStore((s) => s.project), mode = useStore((s) => s.mode), { path } = useRoute();
  const boot = () => refreshMe().catch((e: ApiErr) => { if (e.status === 401 || e.status === 403) setState({ auth: "out" }); else setTimeout(boot, 2500); });
  useEffect(() => { void boot(); /* faqat bir marta */ }, []);
  useEffect(() => {
    if (auth !== "in") return;
    // bo'sh vaqtda qolgan sahifalar oldindan olinadi: bosilganda darhol ochiladi
    const t = setTimeout(() => { const l = Object.values(ROUTES).filter((r) => !r.admin); const next = () => { const r = l.shift(); if (r) void r.load().catch(() => {}).then(() => setTimeout(next, 30)); }; next(); }, 1200);
    const back = () => { if (!document.hidden) void refreshMe().catch(() => {}); };
    document.addEventListener("visibilitychange", back);
    const every = setInterval(back, 60000);
    return () => { clearTimeout(t); clearInterval(every); document.removeEventListener("visibilitychange", back); };
  }, [auth]);
  useEffect(() => { if (auth === "in" && path === "/kirish") go("/", { replace: true }); }, [auth, path]);

  if (auth === "wait") return <Boot />;
  if (auth === "out") return <Suspense fallback={<Boot />}><Login /></Suspense>;
  const bare = ROUTES[path]?.bare;
  if (bare) return <div id="bare"><Screen path={path} /></div>;
  return <Shell path={path}><Screen key={`${project}|${mode}`} path={path} /></Shell>;
}
export const logout = async () => { await call("POST", "/auth/logout", {}); toast("Hisobdan chiqdingiz"); };
