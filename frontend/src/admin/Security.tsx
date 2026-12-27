import { post, stale, useGet } from "../lib/api";
import { phone, when } from "../lib/format";
import { go, link } from "../lib/router";
import { B, Fail, Head, Ic, Plane, Sec, Wait } from "../ui/kit";
import { confirm, toast } from "../ui/layers";

type Dev = { device: string; reason: string; auto: boolean; created_at: string; user_id: number | null; user: string | null; phone: string | null };
export default function Security() {
  const { data: d, error, reload } = useGet<Dev[]>("/admin/devices", { every: 30000 });
  const open = async (x: Dev) => { if (!(await confirm({ title: "Qurilma ochilsinmi?", text: "Shu qurilmadan yana kirish va hisob ochish mumkin boʻladi.", ok: "Ochish" }))) return; try { await post("/admin/devices/open", { device: x.device }); await reload(); stale("/admin/audit"); toast("Qurilma ochildi"); } catch (q) { toast((q as Error).message, { bad: true }); } };
  return <><Head title="Xavfsizlik" p="Bloklangan qurilmalar va shubhali hisoblar." /><Plane>
    <div className="list"><a className="li li-go" {...link("/admin/foydalanuvchilar?f=shubhali")}><Ic n="users" /><span className="li-t"><b>Shubhali hisoblar</b><span>Bitta qurilmada bir nechta hisob, telefon soati boshqa davlatniki yoki qurilmasi bloklangan</span></span></a></div>
    <Sec h="Bloklangan qurilmalar">{!d ? (error ? <Fail e={error} retry={reload} title="Roʻyxat ochilmadi" /> : <Wait k="list" />) : !d.length ? <p className="t-2">Hozir bloklangan qurilma yoʻq. Hisobni bloklasangiz, uning qurilmasi ham shu yerga tushadi.</p>
      : <div className="list">{d.map((x) => <div key={x.device} className="li"><span className="li-t"><b className="num">{x.device.slice(0, 8).toUpperCase()}</b><span>{x.reason}{x.auto ? ", avtomatik" : ""}. {when(x.created_at)}</span>{x.user && <button type="button" className="link t-caption" onClick={() => go(`/admin/foydalanuvchilar?id=${x.user_id}`)}>{x.user}, {phone(x.phone!)}</button>}</span><B k="btn-sm" onClick={() => void open(x)}>Ochish</B></div>)}</div>}</Sec></Plane></>;
}
