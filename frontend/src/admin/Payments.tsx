import { useGet } from "../lib/api";
import { phone, short, som } from "../lib/format";
import { go, setQ, useRoute } from "../lib/router";
import type { Paged } from "../lib/types";
import { Chips, Empty, Fail, Head, Plane, row, Seg, Wait } from "../ui/kit";
import { Topups } from "./Topups";
import type { APay } from "./types";

const ST: Record<string, [string, string]> = { paid: ["Toʻlandi", "st-ok"], pending: ["Kutilmoqda", "st-wait"], processing: ["Toʻlanmoqda", "st-wait"], cancelled: ["Bekor boʻldi", "st-bad"], expired: ["Toʻlanmadi", ""] }, NAME: Record<string, string> = { click: "Click", payme: "Payme" };
const KART = { "": "pending", tasdiqlangan: "approved", rad: "rejected" } as const;
export default function Payments() {
  const { q } = useRoute(), on = q.get("tur") === "online", s = (q.get("status") ?? "") as keyof typeof KART;
  return <><Head title="Toʻlovlar" p="Balans toʻldirishlar." /><Plane><div className="toolbar ad-ptab"><Seg label="Toʻlov turi" v={on ? "online" : ""} set={(v) => setQ({ tur: v, status: "", page: "" })} items={[["", "Chek bilan"], ["online", "Click, Payme"]]} />{!on && <Chips label="Holat" v={s} set={(v) => setQ({ status: v, page: "" })} items={[["", "Kutmoqda"], ["tasdiqlangan", "Tasdiqlangan"], ["rad", "Rad etilgan"]]} />}</div>{on ? <Online /> : <Topups key={s} st={KART[s] ?? "pending"} page={Number(q.get("page")) || 1} />}</Plane></>;
}
function Online() {
  const { q } = useRoute(), st = (q.get("status") ?? "") as "" | "tolandi" | "kutilmoqda" | "bekor", page = Number(q.get("page")) || 1, { data: d, error, reload } = useGet<Paged<APay>>(`/admin/payments?status=${st}&page=${page}`, { every: 20000 });
  return <><div className="toolbar"><Chips label="Holat" v={st} set={(v) => setQ({ status: v, page: "" })} items={[["", "Hammasi"], ["tolandi", "Toʻlandi"], ["kutilmoqda", "Kutilmoqda"], ["bekor", "Oʻtmadi"]]} /></div>
    {!d ? (error ? <Fail e={error} retry={reload} title="Toʻlovlar ochilmadi" /> : <Wait />) : !d.items.length ? <Empty title={st ? "Bunday toʻlov yoʻq" : "Hali toʻlov yoʻq"} text="Kimdir Click yoki Payme orqali toʻlasa, shu yerda koʻrinadi." />
      : <><div className="tbl-wrap"><table className="tbl b-tbl"><thead><tr><th>Kim</th><th>Usul</th><th>Hisob raqami</th><th>Holat</th><th className="r">Summa</th><th className="r">Vaqt</th></tr></thead><tbody>{d.items.map((x) => <tr key={x.id} {...row(() => go(`/admin/foydalanuvchilar?id=${x.user_id}`))} aria-label={`${x.user}, hisobini ochish`}><td className="c-main" data-m="m">{x.user}<span className="vh">, {phone(x.phone)}</span></td><td className="c-text" data-m="t">{NAME[x.provider] ?? x.provider}, {som(x.amount)}</td><td className="c-dim num">{x.id}</td><td data-m="s"><span className={`st ${ST[x.status]?.[1] ?? ""}`}>{ST[x.status]?.[0] ?? x.status}</span></td><td className="c-num">{som(x.amount)}</td><td className="c-dim r" data-m="d">{short(x.paid_at ?? x.created_at)}</td></tr>)}</tbody></table></div>
        {(page > 1 || d.more) && <div className="pager"><span>{page}-sahifa</span><div><button type="button" className="btn btn-quiet btn-sm" disabled={page <= 1} onClick={() => setQ({ page: String(page - 1) })}>Oldingi</button><button type="button" className="btn btn-quiet btn-sm" disabled={!d.more} onClick={() => setQ({ page: String(page + 1) })}>Keyingi</button></div></div>}</>}</>;
}
