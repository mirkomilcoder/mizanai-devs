import { useState } from "react";
import { useGet } from "../lib/api";
import { phone, short, som, when } from "../lib/format";
import { go, setQ, useRoute } from "../lib/router";
import type { Paged } from "../lib/types";
import { B, Chips, CloseBtn, Drawer, Fail, Head, Plane, row, Search, St, Wait } from "../ui/kit";
import { Bubble, tickOf, Track } from "../ui/message";
import type { AMsg } from "./types";

export default function Messages() {
  const { q } = useRoute(), s = q.get("q") ?? "", st = (q.get("status") ?? "") as "" | "yetdi" | "kutilmoqda" | "xato", page = Number(q.get("page")) || 1, { data: d, error, reload } = useGet<Paged<AMsg>>(`/admin/messages?status=${st}&q=${encodeURIComponent(s)}&page=${page}`, { every: 10000 }), [id, setId] = useState(""), m = d?.items.find((x) => x.id === id);
  return <><Head title="Xabarlar" p="Hamma foydalanuvchilarning jonli kodlari." /><Plane><div className="toolbar b-tool"><Search v={s} set={(v) => setQ({ q: v, page: "" })} ph="Raqam yoki ID" label="Xabar qidirish" /><Chips label="Holat" v={st} set={(v) => setQ({ status: v, page: "" })} items={[["", "Hammasi"], ["yetdi", "Yetdi"], ["kutilmoqda", "Yoʻlda"], ["xato", "Yetmadi"]]} /></div>
    {!d ? (error ? <Fail e={error} retry={reload} title="Xabarlar ochilmadi" /> : <Wait />) : !d.items.length ? <div className="empty b-none"><h3>{s || st ? "Bunday xabar topilmadi" : "Hali jonli kod yuborilmagan"}</h3><p>{s || st ? "Raqamni yoki holatni oʻzgartirib koʻring." : "Birinchi kod ketishi bilan shu yerda koʻrinadi."}</p>{(s || st) && <B onClick={() => setQ({ q: "", status: "" })}>Filtrni tozalash</B>}</div>
      : <><div className="tbl-wrap"><table className="tbl b-tbl"><thead><tr><th>Qabul qiluvchi</th><th>Kim yubordi</th><th>Loyiha</th><th>Holat</th><th className="r">Narx</th><th className="r">Vaqt</th></tr></thead><tbody>{d.items.map((x) => <tr key={x.id} {...row(() => setId(x.id))} aria-label={`${phone(x.to)}, batafsil`}><td className="c-main" data-m="m">{phone(x.to)}</td><td className="c-text" data-m="t">{x.user}</td><td className="c-dim">{x.project}</td><td data-m="s"><St s={x.status} /></td><td className="c-num c-dim">{som(x.price)}</td><td className="c-dim r" data-m="d">{short(x.created_at)}</td></tr>)}</tbody></table></div>
        {(page > 1 || d.more) && <div className="pager"><span>{page}-sahifa</span><div><button type="button" className="btn btn-quiet btn-sm" disabled={page <= 1} onClick={() => setQ({ page: String(page - 1) })}>Oldingi</button><button type="button" className="btn btn-quiet btn-sm" disabled={!d.more} onClick={() => setQ({ page: String(page + 1) })}>Keyingi</button></div></div>}</>}
  </Plane>{m && <Drawer title={phone(m.to)} sub={`Telegram, ${when(m.created_at)}`} onClose={() => setId("")} foot={<><CloseBtn /><B k="grow" onClick={() => go(`/admin/foydalanuvchilar?id=${m.user_id}`)}>Foydalanuvchini ochish</B></>}><div className="b-slice b-bg-telegram"><Bubble code={m.code} at={m.created_at} tick={tickOf(m)} /></div><Track m={m} /><dl className="kv"><dt>Kim yubordi</dt><dd>{m.user}</dd><dt>Loyiha</dt><dd>{m.project}</dd><dt>Mijozdan olindi</dt><dd>{som(m.price)}</dd><dt>Telegramga toʻlandi</dt><dd>{m.cost_usd.toFixed(3)} $</dd><dt>ID</dt><dd className="t-code">{m.id}</dd></dl></Drawer>}</>;
}
