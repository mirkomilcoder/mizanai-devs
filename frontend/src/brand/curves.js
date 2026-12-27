/* DV_CURVE: brend egri chiziqlari maʼlumotga xizmat qiladi.
   horizon(el, {value,max,label,mark,stop})  ufq yoyi, kunlik limit, tepasida raqami. mark: oddiy limit chegarasi (imtiyozda 100), stop: limit tugagan
   meter({value,max,mark,stop,label})  oʻsha yoyning kichigi (HTML satr)
   ribbon(el, {days:[{l,sent,ok}]})    lenta grafik: ustki chet yuborilgan, pastki chet yetgan, qalinlik yetmaganlari
   line(el, {points:[{l,v}],unit})     bitta qatorli silliq grafik
   loader(label)                       yuklanish lentasi (HTML satr)
   Rang CSS tokenlaridan. Oʻlcham oʻzgarsa oʻzi qayta chiziladi. Qiymatni yangilash uchun shu funksiya qayta chaqiriladi. */
(() => {
  let uid = 0;
  const fmt = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const r1 = (v) => Math.round(v * 10) / 10;
  const ros = new WeakMap();
  const watch = (el, draw) => {
    ros.get(el)?.disconnect();
    let w = 0;
    const ro = new ResizeObserver(() => { const n = el.clientWidth; if (n && n !== w) { w = n; draw(); } });
    ros.set(el, ro); ro.observe(el);
    if (el.clientWidth) { w = el.clientWidth; draw(); }
  };
  // Monoton kubik: chiziq maʼlumotdan oshib ketmaydi
  const seg = (p) => {
    const n = p.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    let s = "";
    for (let i = 0; i < n - 1; i++) { const h = (p[i + 1][0] - p[i][0]) / 3; s += `C${r1(p[i][0] + h)} ${r1(p[i][1] + m[i] * h)} ${r1(p[i + 1][0] - h)} ${r1(p[i + 1][1] - m[i + 1] * h)} ${r1(p[i + 1][0])} ${r1(p[i + 1][1])}`; }
    return s;
  };
  const smooth = (p) => `M${r1(p[0][0])} ${r1(p[0][1])}` + seg(p);
  const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * e).find((k) => k >= v && k % 2 === 0) || 2; };

  function horizon(el, o) {
    const id = `hz${++uid}`;
    el.classList.add("hz");
    el.classList.toggle("is-over", !!o.mark && o.value > o.mark); el.classList.toggle("is-stop", !!o.stop);
    watch(el, () => {
      const w = el.clientWidth, H = el.clientHeight, a = w * .75, top = 6;
      const y = (x) => top + H * (1 - Math.sqrt(1 - ((x - w / 2) / a) ** 2));
      const path = (x0, x1) => { let s = ""; for (let i = 0; i <= 48; i++) { const x = x0 + (x1 - x0) * i / 48; s += `${i ? "L" : "M"}${r1(x)} ${y(x).toFixed(2)}`; } return s; };
      const f = Math.min(1, o.value / o.max), X = f * w, L = Math.min(170, w * .24);
      // yorugʻlik: oʻrtasi qalin, ikki uchi yoʻqolib boruvchi yoy boʻlagi
      let up = "", dn = "";
      for (let i = 0; i <= 40; i++) { const u = i / 40, x = X - L * .8 + L * u, b = Math.sin(Math.PI * Math.pow(u, 1.9)) ** 2 * 1.7; if (x < 0 || x > w) continue; up += `${up ? "L" : "M"}${r1(x)} ${(y(x) - b).toFixed(2)}`; dn = `L${r1(x)} ${(y(x) + b).toFixed(2)}` + dn; }
      const mk = o.mark ? o.mark / o.max * w : 0;
      el.innerHTML = `<svg width="${w}" height="${H + top}" viewBox="0 0 ${w} ${H + top}" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${X || 1}" y2="0"><stop offset="0" class="hz-0"/><stop offset=".55" class="hz-1"/><stop offset="1" class="hz-2"/></linearGradient><linearGradient id="${id}t" x1="0" x2="1" y1="0" y2="0"><stop offset="0" class="hz-t0"/><stop offset=".5" class="hz-t1"/><stop offset="1" class="hz-t0"/></linearGradient></defs>
<path d="${path(0, w)}" class="hz-track" stroke="url(#${id}t)"/>${mk ? `<path d="M${r1(mk)} ${r1(y(mk) - 7)}v14" class="hz-mark"/>` : ""}<g class="hz-lit"><path d="${path(0, mk && mk < X ? mk : X)}" stroke="url(#${id})" class="hz-on"/>${mk && mk < X ? `<path d="${path(mk, X)}" class="hz-over"/>` : ""}${up ? `<path d="${up}${dn}Z" class="hz-spark"/>` : ""}</g></svg><div class="hz-label"><b>${fmt(o.value)}<span>/${fmt(o.max)}</span></b><small>${o.label || ""}</small></div>`;
      const lb = el.lastElementChild, hw = lb.offsetWidth / 2, gx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gutter")) * parseFloat(getComputedStyle(document.documentElement).fontSize), cx = Math.max(gx + hw, Math.min(w - gx - hw, X));
      lb.style.left = cx + "px"; lb.style.top = Math.min(y(cx - hw), y(cx), y(cx + hw)) - top - 8 + "px";
      const s = el.parentElement.style; s.setProperty("--hn", r1(f * 100)); s.setProperty("--hy", r1(y(X) - top) + "px");
    });
  }

  function frame(el, days, max, h, draw, tip) {
    const id = `rc${++uid}`;
    el.classList.add("rc"); el.tabIndex = 0;
    let on = -1;
    watch(el, () => {
      const w = el.clientWidth, narrow = w < 480, pl = Math.max(narrow ? 0 : 44, fmt(max / 2).length * 8 - 4), pr = narrow ? 8 : 20, pt = 22, H = h || (narrow ? 190 : 248), ph = H - pt - 30;
      const X = days.map((_, i) => pl + 14 + (w - pl - pr - 28) * i / (days.length - 1)), Y = (v) => pt + ph * (1 - v / max);
      const step = Math.max(1, Math.ceil(days.length * (narrow ? 46 : 58) / w));
      const grid = [0, .5, 1].map((k) => `<line x1="0" x2="${w}" y1="${r1(Y(max * k))}" y2="${r1(Y(max * k))}" class="rc-g"/>`).join("");
      el.innerHTML = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" aria-hidden="true">${grid}${draw({ X, Y, w, H, id, narrow })}<line class="rc-x" y1="${pt}" y2="${H - 30}"/></svg>`
        + [.5, 1].map((k) => `<span class="rc-y" style="top:${r1(Y(max * k))}px">${fmt(max * k)}</span>`).join("")
        + days.map((d, i) => (days.length - 1 - i) % step ? "" : `<span class="rc-l${i === days.length - 1 ? " is-now" : ""}" style="left:${r1(X[i])}px">${d.l}</span>`).join("")
        + `<div class="rc-tip" hidden></div>`;
      const x = el.querySelector(".rc-x"), t = el.querySelector(".rc-tip");
      const show = (i) => {
        on = i; const v = i >= 0; t.hidden = !v; x.style.opacity = v ? 1 : 0; if (!v) return;
        x.setAttribute("x1", X[i]); x.setAttribute("x2", X[i]); t.innerHTML = tip(days[i]);
        t.style.left = Math.max(0, Math.min(w - t.offsetWidth, X[i] - t.offsetWidth / 2)) + "px";
      };
      const near = (e) => { const p = e.clientX - el.getBoundingClientRect().left; show(X.reduce((b, v, i) => Math.abs(v - p) < Math.abs(X[b] - p) ? i : b, 0)); };
      el.onpointermove = el.onpointerdown = near; el.onpointerleave = el.onblur = () => show(-1);
      el.onkeydown = (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); show(Math.max(0, Math.min(days.length - 1, (on < 0 ? days.length : on) + k))); } else if (e.key === "Escape") show(-1); };
    });
  }
  function ribbon(el, { days, height, unit = "ta" }) {
    const max = nice(Math.max(4, ...days.map((d) => d.sent)) * 1.02);
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", "Yuborilgan va yetgan xabarlar. " + days.map((d) => `${d.t || d.l}: ${d.sent} yuborildi, ${d.ok} yetdi`).join(". "));
    frame(el, days, max, height, ({ X, Y, id }) => {
      const a = days.map((d, i) => [X[i], Y(d.sent)]), b = days.map((d, i) => [X[i], Math.max(Y(d.ok), Y(d.sent) + 3)]), n = days.length - 1, br = [...b].reverse();
      const back = br.map((p) => p), rev = seg(back.map((p) => [-p[0], p[1]])).replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${-x} ${y}`);
      const st = [["0", "lo"], [".12", "hi"], [".3", "mid"], [".46", "lo"], [".62", "hi"], [".78", "mid"], [".92", "lo"], ["1", "hi"]];
      return `<defs><linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">${st.map(([o, c]) => `<stop offset="${o}" class="rc-${c}"/>`).join("")}</linearGradient><linearGradient id="${id}f" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="rc-f0"/><stop offset="1" class="rc-f1"/></linearGradient></defs>
<path d="${smooth(b)}L${r1(X[n])} ${Y(0)}L${r1(X[0])} ${Y(0)}Z" fill="url(#${id}f)"/><path d="${smooth(a)}L${r1(b[n][0])} ${r1(b[n][1])}${rev}Z" fill="url(#${id})" class="rc-band"/><path d="${smooth(a)}" class="rc-top"/><path d="${smooth(b)}" class="rc-bot"/><circle cx="${r1(X[n])}" cy="${r1(a[n][1])}" r="4.5" class="rc-now"/>`;
    }, (d) => `<b>${d.t || d.l}</b><span>${fmt(d.sent)} ${unit} yuborildi</span><span>${fmt(d.ok)} ${unit} yetdi</span>${d.wait ? `<span>${fmt(d.wait)} ${unit} kutilmoqda</span>` : ""}${d.sent - (d.wait || 0) > d.ok ? `<span>${fmt(d.sent - (d.wait || 0) - d.ok)} ${unit} yetmadi</span>` : ""}`);
  }
  function line(el, { points, height, unit = "" }) {
    const max = nice(Math.max(1, ...points.map((d) => d.v)) * 1.02);
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", points.map((d) => `${d.t || d.l}: ${fmt(d.v)} ${unit}`).join(". "));
    frame(el, points, max, height, ({ X, Y, id }) => {
      const a = points.map((d, i) => [X[i], Y(d.v)]), n = points.length - 1;
      return `<defs><linearGradient id="${id}f" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="rc-f0"/><stop offset="1" class="rc-f1"/></linearGradient></defs><path d="${smooth(a)}L${r1(X[n])} ${Y(0)}L${r1(X[0])} ${Y(0)}Z" fill="url(#${id}f)"/><path d="${smooth(a)}" class="rc-line"/><circle cx="${r1(X[n])}" cy="${r1(a[n][1])}" r="4.5" class="rc-now"/>`;
    }, (d) => `<b>${d.t || d.l}</b><span>${fmt(d.v)} ${unit}</span>`);
  }
  const ARC = '<svg viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12C90 1 210 1 300 12"/></svg>';
  const meter = ({ value, max, mark, stop, label = "Bugungi SMS limiti" }) => {
    const over = mark && value > mark, p = (v) => r1(Math.min(100, v / max * 100));
    return `<span class="meter${over ? " is-over" : ""}${stop ? " is-stop" : ""}" style="--v:${p(value)}${mark ? `;--mark:${p(mark)}` : ""}" role="meter" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="${max}" aria-label="${label}">${ARC}${ARC}${over ? ARC : ""}${mark ? "<i></i>" : ""}</span>`;
  };
  const WAVE = "M2 11C12 11 13 2 24 2S37 14 47 14 58 5 70 5";
  const loader = (label = "Yuklanmoqda") => `<span class="loader" role="status"><svg viewBox="0 0 72 16" aria-hidden="true"><path d="${WAVE}" class="loader-t"/><path d="${WAVE}" pathLength="100" class="loader-l"/></svg><span class="vh">${label}</span></span>`;
  window.DV_CURVE = { horizon, meter, ribbon, line, loader, smooth, fmt };
})();
