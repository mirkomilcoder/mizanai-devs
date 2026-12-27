import { setState, useStore } from "../lib/store";
import { copy } from "./layers";
import { Ic } from "./kit";

const API = `${location.origin}/api/v1`;
const q = (v: unknown) => JSON.stringify(v), php = (v: unknown) => (typeof v === "number" ? String(v) : "'" + String(v).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'");
export type Body = Record<string, string | number>;
export const LANGS: [string, string][] = [["curl", "cURL"], ["python", "Python"], ["node", "Node.js"], ["php", "PHP"]];

/** Bitta so'rov, to'rt tilda. */
export function code(path: string, body?: Body, method = body ? "POST" : "GET"): Record<string, string> {
  const b = Object.entries(body ?? {}), has = b.length > 0, url = API + path;
  return {
    curl: `curl ${method === "GET" ? "" : `-X ${method} `}${url} \\\n  -H "Authorization: Bearer $MIZAN_KEY"` + (has ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body)}'` : ""),
    python: `import os, requests\n\nr = requests.${method.toLowerCase()}(\n    "${url}",\n    headers={"Authorization": f"Bearer {os.environ['MIZAN_KEY']}"},\n` + (has ? `    json={\n${b.map(([k, v]) => `        ${q(k)}: ${q(v)},`).join("\n")}\n    },\n` : "") + `    timeout=10,\n)\nprint(r.json())`,
    node: `const r = await fetch("${url}", {\n  method: "${method}",\n  headers: {\n    Authorization: \`Bearer \${process.env.MIZAN_KEY}\`,\n` + (has ? `    "Content-Type": "application/json",\n` : "") + `  },\n` + (has ? `  body: JSON.stringify({\n${b.map(([k, v]) => `    ${k}: ${q(v)},`).join("\n")}\n  }),\n` : "") + `});\nconsole.log(await r.json());`,
    php: `<?php\n$ch = curl_init("${url}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n` + (method === "GET" ? "" : `  CURLOPT_CUSTOMREQUEST => "${method}",\n`) + `  CURLOPT_HTTPHEADER => [\n    "Authorization: Bearer " . getenv("MIZAN_KEY"),\n` + (has ? `    "Content-Type: application/json",\n` : "") + `  ],\n` + (has ? `  CURLOPT_POSTFIELDS => json_encode([\n${b.map(([k, v]) => `    ${php(k)} => ${php(v)},`).join("\n")}\n  ]),\n` : "") + `]);\necho curl_exec($ch);`,
  };
}
const RE = /(\/\/[^\n]*|(?:^|\n)#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`[^`]*`)|\b(import|from|const|let|await|return|async|function|true|false|null|new|print|echo|curl|export|def|if|raise|php|hash_equals)\b|\b(\d+(?:\.\d+)?)\b/g;
/** Kod bo'yash: React elementlari bilan, HTML qo'shilmaydi */
export function Hl({ t }: { t: string }) {
  const out: React.ReactNode[] = []; let i = 0;
  for (const m of t.matchAll(RE)) {
    if (m.index > i) out.push(t.slice(i, m.index));
    out.push(<i key={m.index} className={m[1] ? "c-c" : m[2] ? "c-s" : m[3] ? "c-k" : "c-n"}>{m[0]}</i>); i = m.index + m[0].length;
  }
  out.push(t.slice(i));
  return <>{out}</>;
}
export function Code({ c, langs = LANGS }: { c: Record<string, string>; langs?: [string, string][] }) {
  const lang = useStore((s) => s.lang), cur = langs.some((l) => l[0] === lang) ? lang : langs[0][0], t = c[cur] ?? "";
  return <div className="code"><div className="code-h"><div className="tabs" role="tablist" aria-label="Dasturlash tili">{langs.map(([k, n]) => <button key={k} type="button" className="tab" role="tab" aria-selected={k === cur} onClick={() => setState({ lang: k })}>{n}</button>)}</div>
    <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label="Kodni nusxalash" onClick={(e) => void copy(t, e.currentTarget, "Kod nusxalandi")}><Ic n="copy" /></button></div><pre tabIndex={0}><Hl t={t} /></pre></div>;
}
export const Json = ({ v, h }: { v: unknown; h?: string }) => <div className="code d-code">{h && <div className="code-h">{h}</div>}<pre tabIndex={0}><Hl t={typeof v === "string" ? v : JSON.stringify(v, null, 2)} /></pre></div>;
