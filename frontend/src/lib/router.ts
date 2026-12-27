import { useSyncExternalStore, type MouseEvent } from "react";

/** Oddiy yo'l boshqaruvi: /telegram/tarix?status=xato */
const read = () => ({ path: location.pathname.replace(/\/+$/, "") || "/", q: new URLSearchParams(location.search) });
let cur = read();
const subs = new Set<() => void>();
const tell = () => { cur = read(); subs.forEach((f) => f()); };
addEventListener("popstate", tell);

export const go = (to: string, o: { replace?: boolean } = {}) => {
  if (to === location.pathname + location.search) return;
  const same = to.split("?")[0] === location.pathname;
  history[o.replace ? "replaceState" : "pushState"](null, "", to);
  tell();
  if (!same) scrollTo(0, 0);
};
export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);
/** Manzil parametrini almashtiradi (filtrlar): tarixga yozilmaydi */
export const setQ = (p: Record<string, string>) => {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(p)) if (v) q.set(k, v); else q.delete(k);
  const t = q.toString();
  go(location.pathname + (t ? "?" + t : ""), { replace: true });
};
/** Havola: Ctrl bilan yangi oynada ochiladi, oddiy bosishda sahifa qayta yuklanmaydi */
export const link = (to: string) => ({
  href: to,
  onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); },
});
