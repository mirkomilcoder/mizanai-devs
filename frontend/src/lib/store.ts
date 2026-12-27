import { useSyncExternalStore } from "react";
import type { Me, Mode } from "./types";

type S = { auth: "wait" | "in" | "out"; me: Me | null; project: number | null; mode: Mode; theme: "dark" | "light"; mini: boolean; lang: string; wall: string };
export const ls = {
  get(k: string) { try { return localStorage.getItem("dv." + k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem("dv." + k, v); } catch { /* xususiy rejim */ } },
};
let s: S = {
  auth: ls.get("in") === "1" ? "wait" : "out", me: null, project: Number(ls.get("project")) || null, mode: "live",
  theme: ls.get("theme") === "light" ? "light" : "dark", mini: ls.get("mini") === "1", lang: ls.get("lang") || "curl", wall: "",
};
const subs = new Set<() => void>();
export const getState = () => s;
export const setState = (p: Partial<S>) => {
  s = { ...s, ...p };
  if (p.auth && p.auth !== "wait") ls.set("in", p.auth === "in" ? "1" : "0");
  if (p.project) ls.set("project", String(p.project));
  if (p.theme) ls.set("theme", p.theme);
  if (p.mini !== undefined) ls.set("mini", p.mini ? "1" : "0");
  if (p.lang) ls.set("lang", p.lang);
  paint();
  subs.forEach((f) => f());
};
const on = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useStore = <T,>(f: (s: S) => T): T => useSyncExternalStore(on, () => f(s));

/** Mavzu va rejim ranglari <html> da turadi */
export const paint = () => {
  const r = document.documentElement;
  if (r.dataset.theme !== s.theme) r.dataset.theme = s.theme;
  const test = s.mode === "test" && s.auth === "in";
  if (test) r.dataset.mode = "test"; else delete r.dataset.mode;
  const m = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (m) m.content = s.theme === "light" ? (test ? "#E4E9EE" : "#F2EFE8") : test ? "#080C12" : "#080A0D";
};
export const useMe = () => useStore((x) => x.me)!;
