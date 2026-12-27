import { usePages } from "../lib/api";
import { num, som, when } from "../lib/format";
import { go } from "../lib/router";
import { More } from "../screens/Telegram";
import { Empty, Fail, Head, Plane, Wait } from "../ui/kit";
import { KIND } from "../lib/texts";
import type { Aud } from "./types";

const SET: Record<string, string> = { price_telegram: "narx", basic_hourly: "oddiy, soatiga", basic_daily: "oddiy, kuniga", basic_monthly: "oddiy, oyiga", hourly_limit: "tasdiqlangan, soatiga", daily_limit: "tasdiqlangan, kuniga", monthly_limit: "tasdiqlangan, oyiga", projects_basic: "loyiha, faqat raqam", projects_person: "loyiha, tasdiqlangan", projects_yatt: "loyiha, YATT", projects_mchj: "loyiha, MChJ", no_vpn: "VPN bloki", support_contact: "admin aloqasi", pay_card: "toʻlov kartasi", pay_card_name: "karta egasi", welcome_bonus: "sovgʻa", require_verify: "tasdiqlash", signup_open: "hisob ochish", only_uz: "faqat Oʻzbekiston" }, val = (v: unknown) => (v === true ? "yoqilgan" : v === false ? "oʻchirilgan" : typeof v === "string" ? v || "boʻsh" : num(Number(v)));
const text = ({ action: a, data: d }: Aud): string => { const n = Number(d.amount ?? 0), why = d.reason ? `: ${d.reason}` : ""; switch (a) {
  case "balance": return `${n > 0 ? "Pul qoʻshdi" : "Pul ayirdi"}: ${som(Math.abs(n))}. ${d.note ?? ""}`; case "verify": return `Hisobni tasdiqladi${d.kind ? `: ${KIND[d.kind as "person"]}` : ""}`; case "reject": return `Rad etdi${why}`; case "block": return `Blokladi${why}`; case "unblock": return "Blokdan chiqardi"; case "limit": return `Kunlik limit: ${d.daily_limit == null ? "umumiy" : num(Number(d.daily_limit))}`;
  case "role": return d.role === "admin" ? "Admin qildi" : "Admin huquqini oldi"; case "password": return "Vaqtinchalik parol berdi"; case "topup_ok": return `Toʻlov chekini tasdiqladi: ${som(n)}`; case "topup_no": return `Toʻlov chekini rad etdi: ${som(n)}${why}`; case "device_open": return `Qurilmani ochdi: ${d.device}`; case "reply": return "Murojaatga javob berdi"; case "settings": return "Sozlama: " + (Object.entries(d).map(([k, v]) => `${SET[k] ?? k} ${val((v as unknown[])[0])} → ${val((v as unknown[])[1])}`).join(", ") || "oʻzgarishsiz"); default: return a; } };
export default function Audit() {
  const g = usePages<Aud>("/admin/audit", (x) => String(x.id));
  return <><Head title="Jurnal" p="Adminlar qilgan har bir ish. Oʻchirib boʻlmaydi." /><Plane>{!g.data ? (g.error ? <Fail e={g.error} retry={g.reload} title="Jurnal ochilmadi" /> : <Wait />) : !g.items.length ? <Empty title="Hali yozuv yoʻq" text="Pul qoʻshish, tasdiqlash, bloklash kabi ishlar shu yerda yoziladi." />
    : <><div className="tbl-wrap"><table className="tbl ad-aud"><thead><tr><th>Kimga</th><th>Nima qilindi</th><th>Admin</th><th>IP</th><th className="r">Vaqt</th></tr></thead><tbody>{g.items.map((x) => <tr key={x.id}><td className="c-main" data-m="m">{x.user_id ? <button type="button" className="link" onClick={() => go(`/admin/foydalanuvchilar?id=${x.user_id}`)}>{x.user}</button> : "Hammaga"}</td><td className="c-text" data-m="t" title={text(x)}>{text(x)}</td><td className="c-dim" data-m="s">{x.admin}</td><td className="c-dim t-code">{x.ip}</td><td className="c-dim r" data-m="d">{when(x.created_at)}</td></tr>)}</tbody></table></div>{g.more && <More next={g.next} />}</>}</Plane></>;
}
