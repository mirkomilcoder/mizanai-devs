const NB = "\u00a0";
export const num = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NB);
export const som = (n: number) => `${num(n)}${NB}soʻm`;
export const digits = (v: string) => (v || "").replace(/\D/g, "").replace(/^998(?=\d)/, "").slice(0, 9);
export const nice = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
/* Qabul qiluvchi: "901234567" (Oʻzbekiston) yoki "+79991234567" (boshqa davlat, + bilan yoziladi) */
const CC = /^(1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})/;
export const isAbroad = (v: string) => /^\s*\+/.test(v) && !/^\+?998/.test(v.replace(/[^\d+]/g, ""));
export const recipient = (v: string) => (isAbroad(v) ? "+" + v.replace(/\D/g, "").slice(0, 15) : digits(v));
export const niceTo = (v: string) => { if (!isAbroad(v)) return nice(digits(v)); const d = v.replace(/\D/g, "").slice(0, 15), c = CC.exec(d)?.[0] ?? d; return "+" + [c, ...(d.slice(c.length).match(/\d{1,3}/g) ?? [])].join(" "); };
export const phone = (v: string) => (isAbroad(v) ? niceTo(v) : `+998 ${nice(digits(v))}`);
export const pct = (a: number, b: number) => (b ? (Math.round((a / b) * 1000) / 10).toString().replace(".", ",") : "0") + "%";
export const p2 = (n: number) => String(n).padStart(2, "0");

const OY = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const KUN = ["Yak", "Du", "Se", "Chor", "Pay", "Ju", "Sha"];
type D = string | Date;
const d_ = (v: D) => (v instanceof Date ? v : new Date(v));
const day0 = (v: Date) => new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime();
export const time = (v: D) => `${p2(d_(v).getHours())}:${p2(d_(v).getMinutes())}`;
export const timeS = (v: D) => `${time(v)}:${p2(d_(v).getSeconds())}`;
export const daysAgo = (v: D) => Math.round((day0(new Date()) - day0(d_(v))) / 864e5);
export const date = (v: D) => {
  const d = d_(v), y = d.getFullYear();
  return `${d.getDate()}-${OY[d.getMonth()]}${y === new Date().getFullYear() ? "" : ` ${y}`}`;
};
export const dayName = (v: D) => ((n) => (n === 0 ? "Bugun" : n === 1 ? "Kecha" : date(v)))(daysAgo(v));
export const when = (v: D) => `${dayName(v)}, ${time(v)}`;
/** Jadval uchun qisqa: bugun bo'lsa faqat soat. */
export const short = (v: D) => (daysAgo(v) ? when(v) : time(v));
export const ago = (v: D) => {
  const m = Math.round((Date.now() - d_(v).getTime()) / 6e4);
  return m < 1 ? "hozirgina" : m < 60 ? `${m} daqiqa oldin` : daysAgo(v) === 0 ? `${Math.floor(m / 60)} soat oldin` : when(v);
};
/** "2026-12-27" (server kuni, Toshkent) -> mahalliy sana, vaqt mintaqasi surilmaydi */
export const dayOf = (s: string) => ((a) => new Date(+a[0], +a[1] - 1, +a[2]))(s.split("-"));
export const wday = (d: Date) => KUN[d.getDay()];
export const secs = (a: string, b: string) => Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 1000));

const OPS: Record<string, string> = { 20: "Beeline", 90: "Beeline", 91: "Beeline", 93: "Ucell", 94: "Ucell", 50: "Ucell", 55: "Ucell", 97: "Mobiuz", 88: "Mobiuz", 87: "Mobiuz", 95: "Uzmobile", 99: "Uzmobile", 77: "Uzmobile", 33: "Humans", 98: "Perfectum" };
export const operator = (v: string) => OPS[digits(v).slice(0, 2)] || "";
export const telErr = (d: string) => (!d ? "Telefon raqamini yozing." : d.length < 9 ? `Raqam toʻliq emas, yana ${9 - d.length} ta raqam kerak.` : "");
export const toErr = (v: string) => (isAbroad(v) ? (v.length < 9 ? "Raqam toʻliq emas. Davlat kodi bilan toʻliq yozing." : "") : telErr(v));
export const initials = (a = "", b = "") => ((a[0] || "?") + (b[0] || "")).toUpperCase();
export const newCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
export const uid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
export const device = (a: string) => { const s = /iPhone/.test(a) ? "iPhone" : /iPad/.test(a) ? "iPad" : /Android/.test(a) ? "Android" : /Windows/.test(a) ? "Windows" : /Mac OS/.test(a) ? "Mac" : /Linux/.test(a) ? "Linux" : "Qurilma", b = /Edg\//.test(a) ? "Edge" : /OPR\//.test(a) ? "Opera" : /YaBrowser/.test(a) ? "Yandex" : /Firefox|FxiOS/.test(a) ? "Firefox" : /Chrome|CriOS/.test(a) ? "Chrome" : /Safari/.test(a) ? "Safari" : ""; return b ? `${s}, ${b}` : s; };
