import { dropCache, get, stale } from "./api";
import { getState, setState } from "./store";
import type { Me } from "./types";

let last = 0;
/** Hisob, balans va limitni yangilaydi. */
export async function refreshMe(): Promise<void> {
  const n = ++last, me = await get<Me>("/panel/me");
  if (n !== last) return;
  const { project, me: old } = getState();
  const ok = me.projects.some((p) => p.id === project);
  setState({ auth: "in", me: old && JSON.stringify(old) === JSON.stringify(me) ? old : me, ...(ok ? {} : { project: me.projects[0]?.id ?? null }) });
}
/** Xabar ketgandan yoki pul harakatlangandan keyin hamma bog'liq ko'rinish yangilanadi */
export const touched = () => { void refreshMe().catch(() => {}); for (const p of ["/panel/home", "/panel/messages", "/panel/stats", "/panel/ledger"]) stale(p); };
export const signedOut = () => { dropCache(); setState({ auth: "out", me: null, mode: "live" }); };
export const signedIn = async () => { dropCache(); await refreshMe(); };
