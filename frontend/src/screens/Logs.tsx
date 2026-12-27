import { useState } from "react";
import { usePages } from "../lib/api";
import { daysAgo, timeS, when } from "../lib/format";
import { go, setQ, useRoute } from "../lib/router";
import type { Log } from "../lib/types";
import { Json } from "../ui/code";
import { B, Chips, CloseBtn, Drawer, Empty, Fail, Head, Plane, row, Wait } from "../ui/kit";
import { More } from "./Telegram";

const Cs = ({ c }: { c: number }) => <span className={`st ${c < 400 ? "st-ok" : "st-bad"}`}>{c}</span>;
const note = (l: Log) => (l.status < 400 ? (l.path.endsWith("/send") ? `Kod qabul qilindi${l.request?.to ? `: ${l.request.to}` : ""}` : l.path.endsWith("/balance") ? "Balans" : "Xabar holati") : String(l.response?.message ?? l.error));
export default function Logs() {
  const { q } = useRoute(), st = (q.get("status") ?? "") as "" | "ok" | "xato", g = usePages<Log>(`/panel/logs?status=${st}`, (l) => l.created_at, { every: 10000 }), [id, setId] = useState(""), one = g.items.find((x) => x.id === id), blank = g.data && !g.items.length && !st;
  return <><Head title="Loglar" p="Har bir API soʻrovi va javobi." /><Plane>{!blank && <div className="toolbar d-bar"><Chips label="Holat" v={st} set={(v) => setQ({ status: v })} items={[["", "Hammasi"], ["ok", "Muvaffaqiyatli"], ["xato", "Xato"]]} /></div>}
    {!g.data ? (g.error ? <Fail e={g.error} retry={g.reload} title="Loglar ochilmadi" /> : <Wait />) : blank ? <Empty title="Hali soʻrov kelmagan" text="Kalit bilan birinchi soʻrovni yuboring, u shu yerda koʻrinadi."><B k="btn-gold" onClick={() => go("/hujjatlar")}>Kod namunasi</B></Empty>
      : !g.items.length ? <div className="empty b-none"><h3>{st === "xato" ? "Xato soʻrov yoʻq" : "Bunday soʻrov topilmadi"}</h3><p>Boshqa holatni tanlab koʻring.</p><B onClick={() => setQ({ status: "" })}>Hammasini koʻrish</B></div>
        : <><div className="tbl-wrap"><table className="tbl tbl-sm d-logs"><thead><tr><th>Soʻrov</th><th>Izoh</th><th>Kod</th><th className="d-w">Kalit</th><th className="r d-w">Javob vaqti</th><th className="r">Vaqt</th></tr></thead><tbody>{g.items.map((l) => <tr key={l.id} {...row(() => setId(l.id))} aria-label={`${l.method} ${l.path}, batafsil`}><td className="c-main" data-m="m"><span className="d-req"><span className="tag tag-code">{l.method}</span><span className="t-code">{l.path.replace("/api/v1", "")}</span></span></td><td className="c-text" data-m="t">{note(l)}</td><td data-m="s"><Cs c={l.status} /></td><td className="c-dim d-w t-code">{l.key_mask}</td><td className="c-num c-dim d-w">{Math.round(l.ms)} ms</td><td className="c-dim r" data-m="d">{daysAgo(l.created_at) ? when(l.created_at) : timeS(l.created_at)}</td></tr>)}</tbody></table></div>{g.more && <More next={g.next} />}</>}
  </Plane>{one && <Drawer title={<span className="d-path">{one.path}</span>} sub={when(one.created_at)} onClose={() => setId("")} foot={<CloseBtn />}><dl className="kv"><dt>Javob</dt><dd><Cs c={one.status} /></dd><dt>Javob vaqti</dt><dd>{Math.round(one.ms)} ms</dd><dt>Kalit</dt><dd className="t-code">{one.key_mask}</dd><dt>IP manzil</dt><dd className="t-code">{one.ip}</dd><dt>ID</dt><dd className="t-code">{one.id}</dd></dl>{one.request && <Json h="Soʻrov" v={one.request} />}{one.response && <Json h="Javob" v={one.response} />}</Drawer>}</>;
}
