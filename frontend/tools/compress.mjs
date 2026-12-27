// Fayllar oldindan siqiladi: server har so'rovda siqib o'tirmaydi
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk("dist")) {
  if (!/\.(js|css|html|svg|json|txt)$/.test(f)) continue;
  const b = readFileSync(f);
  writeFileSync(f + ".gz", gzipSync(b, { level: 9 }));
  writeFileSync(f + ".br", brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
}
