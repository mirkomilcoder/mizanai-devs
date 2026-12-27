import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getState, ls, setState } from "./store";
import type { Paged } from "./types";

export class ApiErr extends Error {
  constructor(public code: string, message: string, public status = 0, public field = "", public retry = 0) { super(message); }
}
const early = (window as unknown as { __early?: Record<string, Promise<Response | undefined> | undefined> }).__early ?? {};
const OFFLINE = () => new ApiErr("offline", "Internet aloqasi uzildi. Qayta urinib koʻring.");

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
/** Qurilma belgisi: tasodifiy, himoya uchun. Cookie oʻchirilsa ham server shu qurilmani taniydi */
const DEVICE = (() => { let v = ls.get("device") ?? ""; if (!/^[0-9a-f]{32}$/.test(v)) { v = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join(""); ls.set("device", v); } return v; })();

export async function call<T = unknown>(method: string, path: string, body?: unknown, head: Record<string, string> = {}): Promise<T> {
  const s = getState(), h: Record<string, string> = { "X-Panel": "1", "X-Mode": s.mode, "X-Device": DEVICE, "X-TZ": TZ, ...head };
  if (s.project) h["X-Project"] = String(s.project);
  if (body !== undefined) h["Content-Type"] = "application/json";
  let r: Response | undefined;
  try {
    const e = method === "GET" ? early[path] : undefined; if (e !== undefined) { delete early[path]; r = await e; } // index.html oldindan boshlagan
    r ??= await fetch("/api" + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  } catch { throw OFFLINE(); }
  const j = await r.json().catch(() => null);
  if (r.ok) return j as T;
  if (j?.error === "device_blocked" && getState().auth !== "out") { cache.clear(); setState({ auth: "out", me: null, wall: j.message }); }
  if ((j?.error === "region_blocked" || j?.error === "vpn_blocked") && Date.now() - Number(sessionStorage.getItem("dv.geo") || 0) > 10000) { sessionStorage.setItem("dv.geo", String(Date.now())); location.reload(); } // server sababini aytadigan sahifani beradi
  if (r.status === 401 && getState().auth === "in") { cache.clear(); setState({ auth: "out", me: null }); }
  throw new ApiErr(j?.error ?? "server_error", j?.message ?? "Server javob bermadi. Birozdan keyin qayta urinib koʻring.", r.status, j?.field ?? "", Number(r.headers.get("retry-after") || 0));
}
/** Fayl baytlari: yuklash va (admin) koʻrish */
export async function sendFile<T>(path: string, name: string, b: Blob): Promise<T> {
  let r: Response; try { r = await fetch("/api" + path, { method: "POST", body: b, headers: { "X-Panel": "1", "X-Device": DEVICE, "X-TZ": TZ, "X-Name": encodeURIComponent(name.slice(-80)), "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(90000) }); } catch { throw OFFLINE(); }
  const j = await r.json().catch(() => null); if (r.ok) return j as T;
  throw new ApiErr(j?.error ?? "server_error", j?.message ?? "Fayl yuklanmadi. Qayta urinib koʻring.", r.status, j?.field ?? "");
}
export async function getBytes(path: string): Promise<Uint8Array> { const r = await fetch("/api" + path, { headers: { "X-Panel": "1" } }); if (!r.ok) throw new ApiErr("server_error", "Fayl ochilmadi.", r.status); return new Uint8Array(await r.arrayBuffer()); }
export const get = <T,>(p: string) => call<T>("GET", p);
export const post = <T = { ok: true }>(p: string, b: unknown = {}, h?: Record<string, string>) => call<T>("POST", p, b, h);
export const put = <T = { ok: true }>(p: string, b: unknown) => call<T>("PUT", p, b);
export const del = <T = { ok: true }>(p: string) => call<T>("DELETE", p);

/* ---------- kesh: qaytib kelgan sahifa darhol ko'rinadi, orqada yangilanadi ---------- */
type Entry = { data?: unknown; err?: ApiErr; at: number; busy?: Promise<void>; v: number; seq: number };
const cache = new Map<string, Entry>(), subs = new Map<string, Set<() => void>>();
const keyOf = (p: string) => ((s) => `${s.project}|${s.mode}|${p}`)(getState());
const ent = (k: string) => { let e = cache.get(k); if (!e) cache.set(k, (e = { at: 0, v: 0, seq: 0 })); return e; };
const tell = (k: string) => { ent(k).v++; subs.get(k)?.forEach((f) => f()); };

export function load(p: string, force = false): Promise<void> {
  const k = keyOf(p), e = ent(k);
  if (e.busy && !force) return e.busy;
  const n = ++e.seq;
  const run: Promise<void> = get(p).then((d) => { if (n !== e.seq) return; if (JSON.stringify(d) !== JSON.stringify(e.data)) e.data = d; e.err = undefined; e.at = Date.now(); },
    (x: ApiErr) => { if (n === e.seq) e.err = x; }).finally(() => { if (e.busy === run) e.busy = undefined; tell(k); });
  e.busy = run;
  return run;
}
export const peek = <T,>(p: string) => cache.get(keyOf(p))?.data as T | undefined;
export const poke = <T,>(p: string, f: (d: T) => T) => { const k = keyOf(p), e = ent(k); if (e.data !== undefined) { e.data = f(e.data as T); e.seq++; tell(k); } };
/** Kesh eskirdi: ochiq turganlari darhol qayta olinadi */
export const stale = (prefix: string) => { for (const [k, e] of cache) { const p = k.split("|").slice(2).join("|"); if (!p.startsWith(prefix)) continue; e.at = 0; if (subs.get(k)?.size && k === keyOf(p)) void load(p, true); } };
export const dropCache = () => cache.clear();
export const warm = (p: string) => { if (Date.now() - ent(keyOf(p)).at > 15000) void load(p); };

export function useGet<T>(p: string | null, o: { every?: number } = {}) {
  const k = p ? keyOf(p) : "", every = o.every ?? 0;
  const sub = useCallback((f: () => void) => { if (!k) return () => {}; let s = subs.get(k); if (!s) subs.set(k, (s = new Set())); s.add(f); return () => { s.delete(f); }; }, [k]);
  useSyncExternalStore(sub, () => (k ? ent(k).v : 0));
  useEffect(() => {
    if (!p) return;
    if (Date.now() - ent(k).at > 3000) void load(p);
    const back = () => { if (!document.hidden && Date.now() - ent(k).at > 15000) void load(p); };
    document.addEventListener("visibilitychange", back);
    const t = every ? setInterval(() => { if (!document.hidden) void load(p); }, every) : 0;
    return () => { document.removeEventListener("visibilitychange", back); clearInterval(t); };
  }, [k, p, every]);
  const e = k ? ent(k) : null;
  return { data: e?.data as T | undefined, error: e?.err, reload: useCallback(() => (p ? load(p, true) : Promise.resolve()), [p]) };
}

/** Sahifalab yuklanadigan ro'yxat: birinchi qismi keshda va yangilanib turadi, davomi "Yana" bilan qo'shiladi. */
export function usePages<T extends { id: string | number }>(p: string, cursor: (x: T) => string, o: { every?: number } = {}) {
  const g = useGet<Paged<T>>(p, o), k = keyOf(p), [ext, setExt] = useState<{ k: string; items: T[]; more: boolean } | null>(null), old = ext?.k === k ? ext : null;
  const seen = new Set<T["id"]>(), items = [...(g.data?.items ?? []), ...(old?.items ?? [])].filter((x) => !seen.has(x.id) && seen.add(x.id));
  const next = async () => {
    const last = items[items.length - 1]; if (!last) return;
    const r = await get<Paged<T>>(`${p}${p.includes("?") ? "&" : "?"}before=${encodeURIComponent(cursor(last))}`);
    setExt({ k, items: [...items, ...r.items], more: r.more });
  };
  return { ...g, items, more: old ? old.more : (g.data?.more ?? false), next };
}
