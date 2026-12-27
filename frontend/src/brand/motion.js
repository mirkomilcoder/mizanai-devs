/* DV_MOTION: panelning butun harakati. Oldin ribbon-v1.js, icons.js va motion.css yuklanadi. API: docs/COMPONENTS.md, "Ikon va harakat".
   Qoida: faqat transform va opacity (WAAPI), istisno: menyu boʻlimi balandligi. prefers-reduced-motion da har bir funksiya darhol oxirgi holatga oʻtadi.
   Har funksiya bekor boʻlsa ham, qayta chaqirilsa ham oxirgi holat toʻgʻri qoladi va orqasidan inline uslub qoldirmaydi. */
(() => {
  const root = document.documentElement, RM = matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => RM.matches || !Element.prototype.animate;
  const E = { out: "cubic-bezier(.16,1,.3,1)", std: "cubic-bezier(.22,1,.36,1)", in: "cubic-bezier(.5,0,.75,0)", rib: "cubic-bezier(.45,.05,.2,1)" };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  const S = (t, a, b) => { const v = clamp((t - a) / (b - a)); return v * v * (3 - 2 * v); };
  const fmt = (v) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const kill = (a) => { try { a.cancel(); } catch (e) { /* allaqachon tugagan */ } };
  // Animatsiya tugashi: yashirin oynada finish kechiksa ham ish toʻxtab qolmaydi
  const over = (a, ms) => new Promise((r) => { const t = setTimeout(r, ms + 220); a.onfinish = a.oncancel = () => { clearTimeout(t); r(); }; });
  const DONE = Promise.resolve();
  const bez = (x1, y1, x2, y2) => (x) => { // cubic-bezier(x1,y1,x2,y2) qiymati
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 18; i++) { const v = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3; v < x ? (lo = t) : (hi = t); t = (lo + hi) / 2; }
    return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3;
  };

  /* ================= 1. Kirish: lenta =================
     Geometriya, metall va ochilish vendor/ribbon-v1.js dan oʻzgarishsiz. Bu yerda faqat yoritish: qoʻshimcha ikki uniform.
     lt = yorugʻ mavzu (metall toʻqroq titanga suriladi, aks holda yorugʻ joyi sutrang fonda yoʻqoladi), gw = yurayotgan nur kuchi. */
  function relight(rb) {
    const gl = rb.gl, old = gl.getParameter(gl.CURRENT_PROGRAM), src = gl.getAttachedShaders(old).map((s) => [gl.getShaderParameter(s, gl.SHADER_TYPE), gl.getShaderSource(s)]);
    const pr = gl.createProgram();
    for (let [type, code] of src) {
      if (type === gl.FRAGMENT_SHADER) code = code
        .replace("vec3 ramp(float v){", `uniform float lt,gw;
vec3 rampL(float v){vec3 c=mix(vec3(.105,.103,.104),vec3(.205,.196,.186),smoothstep(0.,.18,v));c=mix(c,vec3(.335,.31,.283),smoothstep(.18,.4,v));c=mix(c,vec3(.52,.462,.392),smoothstep(.4,.62,v));c=mix(c,vec3(.735,.64,.51),smoothstep(.62,.82,v));return mix(c,vec3(.9,.81,.67),smoothstep(.82,1.,v));}
vec3 ramp(float v){if(lt>.5)return rampL(v);`)
        .replace("lit+=.4*exp", "lit+=.4*gw*exp")
        .replace("e=vec3(1.,.914,.812)", "e=mix(vec3(1.,.914,.812),vec3(.93,.84,.7),lt)")
        .replace(" float al=cov*B.z;", " col=mix(col,vec3(.38,.31,.23),lt*step(B.z,.9));\n col=mix(col,vec3(.2,.176,.148),lt*.62*(1.-smoothstep(.2*dpr,1.1*dpr,d)));\n float al=cov*mix(B.z,min(1.,B.z*1.2),lt);");
      const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(pr, s);
    }
    ["m", "w", "l"].forEach((n) => gl.bindAttribLocation(pr, gl.getAttribLocation(old, n), n));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null; // eski dastur bilan davom etadi
    gl.useProgram(pr);
    for (const n in rb.u) rb.u[n] = gl.getUniformLocation(pr, n);
    const lt = gl.getUniformLocation(pr, "lt"), gw = gl.getUniformLocation(pr, "gw");
    return (light, glow) => { gl.uniform1f(lt, light ? 1 : 0); gl.uniform1f(gw, glow); };
  }

  const OPEN = 1.75; // lenta toʻliq ochilguncha, soniya
  function intro(el, { onReady } = {}) {
    if (el.dvIntro) el.dvIntro.destroy();
    const box = document.createElement("div");
    box.className = "dvi"; box.setAttribute("aria-hidden", "true");
    box.innerHTML = `<svg class="dvi-limb" width="100%" height="100%"><defs><linearGradient id="dvi-l" x1=".2" y1="0" x2=".95" y2=".9"><stop offset=".45" class="dvi-l0"/><stop offset=".72" class="dvi-l1"/><stop offset="1" class="dvi-l0"/></linearGradient></defs><circle stroke="url(#dvi-l)"/></svg>
<div class="dvi-ground"><div class="dvi-warm"><i></i><i></i><i></i></div></div>
<svg class="dvi-edge"><defs><linearGradient id="dvi-e"><stop offset=".04" class="dvi-e0"/><stop offset=".5" class="dvi-e1"/><stop offset=".96" class="dvi-e0"/></linearGradient></defs><path/></svg><div class="dvi-mark"></div>`;
    el.prepend(box);
    const q = (s) => box.querySelector(s), mark = q(".dvi-mark"), warm = [...box.querySelectorAll(".dvi-warm i")], edge = q(".dvi-edge path");
    const light = () => root.dataset.theme === "light";
    let rb = null, lit = null, dead = false, on = false, seen = true, t = 0, last = 0, told = false, next = 11, glint = -9, fx = 0, near = 0, wantX = 0, wantN = 0;
    const still = () => { rb = null; box.classList.add("is-still"); mark.innerHTML = window.MZ ? MZ.metalSVG({ edge: 6 }) : ""; tell(); };
    const tell = () => { if (!told) { told = true; if (onReady) Promise.resolve().then(onReady); } };

    const paint = () => {
      const g = t - glint, x = clamp(t / OPEN), auto = g < 2.6 ? S(g, 0, .4) * (1 - S(g, 2, 2.6)) : 0;
      let sweep = -.35 + S(t, .45, 2.5) * 1.75, glow = t < 2.7 ? 1 : 0;
      if (glint > 0) { sweep = -.2 + clamp(g / 2.6) * 1.4; glow = .8 * auto; }
      if (near > .02 && t > 2.7) { sweep = mix(sweep, fx, Math.min(1, near / Math.max(.02, glow + near))); glow = Math.max(glow * (1 - near), near * .85); }
      if (lit) lit(light(), glow);
      rb.draw({ form: .5 - .5 * Math.cos(Math.PI * Math.pow(x, .92)), time: t * (t < 2 ? 1 : .62) + (t < 2 ? 0 : .76), sweep, air: S(t, 1.5, 3.4), width: .8 });
    };
    const frame = (now) => {
      if (dead) return;
      if (!box.isConnected) return api.destroy();
      if (!on) return;
      requestAnimationFrame(frame);
      if (t > 3 && near < .02 && wantN === 0 && now - last < 30) return; // dam olishda 30 kadr yetadi
      t += last ? Math.min(.05, (now - last) / 1000) : 0; last = now; // sekin kadr sakratmaydi, faqat kechiktiradi
      fx += (wantX - fx) * .09; near += (wantN - near) * .07;
      if (t > next) { glint = t; next = t + 9 + (t * 7.3) % 5; pulse(); }
      paint();
      if (t > OPEN) tell();
    };
    // Belgi ustidan nur oʻtganda yuzadagi aks ham shu tartibda yonadi
    const pulse = () => warm.forEach((n, i) => n.animate([{ opacity: .9 }, { opacity: 1, offset: .4 }, { opacity: .9 }], { duration: 900, delay: 250 + i * 620, easing: "ease-in-out" }));
    const run = () => { const go = seen && !document.hidden && !dead && !!rb; if (go && !on) { on = true; last = 0; requestAnimationFrame(frame); } else if (!go) on = false; };
    const size = () => {
      const W = box.offsetWidth, H = box.offsetHeight; if (!W || !H) return;
      const ground = q(".dvi-ground"), rx = ground.offsetWidth / 2, ry = clamp(W * .15, 58, 300), hy = ground.offsetTop, w = mark.offsetWidth * .8;
      box.style.setProperty("--in-ry", ry + "px");
      const R = Math.max(w * .92, Math.min(W * .3, hy * 1.15)), c = q(".dvi-limb circle");
      c.setAttribute("cx", W / 2 + w * .06); c.setAttribute("cy", hy - R * .86); c.setAttribute("r", R);
      // yongan chet: oʻrtasi qalin, ikki uchi yoʻqolib boradi
      const L = edge.parentNode.clientWidth, y = (x) => ry * (1 - Math.sqrt(1 - ((x - L / 2) / rx) ** 2));
      let up = "", dn = "";
      for (let i = 0; i <= 48; i++) { const u = i / 48, x = L * u, b = Math.sin(Math.PI * u) ** 2 * 1.3; up += `${i ? "L" : "M"}${x.toFixed(1)} ${(y(x) - b * .5).toFixed(2)}`; dn = `L${x.toFixed(1)} ${(y(x) + b).toFixed(2)}` + dn; }
      edge.setAttribute("d", up + dn + "Z");
      if (rb) { rb.size(mark.offsetWidth, mark.offsetHeight); paint(); }
    };
    const move = (e) => {
      if (e.pointerType === "touch" || !rb) return;
      const r = mark.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, dy = Math.abs(e.clientY - r.top - r.height / 2) / r.height, dx = Math.max(0, Math.abs(x - .5) - .4);
      wantX = clamp((x - .1) / .8, -.1, 1.1) * .9 + .02; wantN = clamp(1.35 - dy * .8 - dx * 3);
      if (near < .02) fx = wantX;
    };
    const leave = () => { wantN = 0; };
    const io = new IntersectionObserver((r) => { seen = r[r.length - 1].isIntersecting; run(); }), ro = new ResizeObserver(size), mo = new MutationObserver(() => { if (rb) paint(); });
    const api = {
      destroy() {
        if (dead) return; dead = true; on = false;
        io.disconnect(); ro.disconnect(); mo.disconnect();
        document.removeEventListener("visibilitychange", run); removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave);
        if (rb) { const x = rb.gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
        box.remove(); delete el.dvIntro;
      },
    };
    el.dvIntro = api;
    if (calm() || !window.MZ) still();
    else try {
      const cv = document.createElement("canvas");
      rb = new MZ.Ribbon(cv); lit = relight(rb);
      cv.addEventListener("webglcontextlost", () => { if (!dead) { still(); on = false; } });
      mark.append(cv);
      const inn = (n, o, delay, duration) => n.animate(o, { duration, delay, easing: E.rib, fill: "backwards" });
      inn(edge.parentNode, [{ opacity: 0 }, { opacity: 1 }], 600, 1100);
      warm.forEach((n, i) => inn(n, [{ opacity: 0 }, { opacity: .9 }], [450, 850, 1250][i], 800));
    } catch (e) { still(); }
    ro.observe(box); io.observe(box); mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", run); addEventListener("pointermove", move, { passive: true }); document.addEventListener("pointerleave", leave);
    size(); run();
    return api;
  }

  /* ================= 2. SMS ketishi =================
     Matn yozilgan joyidan koʻtariladi, lenta egrisi boʻylab uchadi va haqiqiy xabar chiqadigan joyga aniq qoʻnadi. */
  let flight = null;
  const TEXTY = "input,textarea,[contenteditable=true]";
  function sendFlight({ from, to, text = "", html, cls, into = false, onLand } = {}) {
    if (flight) flight.finish();
    let landed = false;
    const land = () => { if (landed) return; landed = true; if (onLand) onLand(); };
    if (calm() || !from || !from.isConnected) { land(); return { done: DONE, finish() {} }; }
    const f = from.getBoundingClientRect(), typed = from.matches(TEXTY), fs = getComputedStyle(from), vw = innerWidth, vh = innerHeight;

    /* qoʻnish joyi: tayyor .bubble, yoki ichiga yangi xabar tushadigan idish, yoki into (kichrayib singadigan nuqta) */
    let hold = null, rect = null, skin = null, room = [], real = null;
    const host = to && to.isConnected ? (into || to.matches(".bubble") ? to : to.querySelector(".device-b,[data-flight]") || to) : null;
    const probe = document.createElement("div");
    probe.className = cls || (host && !into && ([...host.querySelectorAll(".bubble")].pop() || host).className.match(/\bbubble\b/) ? ([...host.querySelectorAll(".bubble")].pop() || host).className : "bubble");
    if (html) probe.innerHTML = html; else probe.textContent = text;
    probe.style.visibility = "hidden";
    if (host && !into && host.matches(".bubble")) { real = host; skin = getComputedStyle(host); rect = host.getBoundingClientRect(); }
    else {
      const free = !host || into, kids = free ? [] : [...host.children], was = kids.map((n) => n.getBoundingClientRect().top);
      if (free) probe.style.cssText += `;position:fixed;left:0;top:0;max-width:${Math.min(320, vw * .78)}px`;
      (free ? document.body : host).append(probe);
      const st = getComputedStyle(probe), r = probe.getBoundingClientRect();
      skin = {}; for (const k of ["font", "letterSpacing", "color", "padding", "borderRadius", "background", "whiteSpace", "textAlign"]) skin[k] = st[k];
      rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      kids.forEach((n, i) => { const d = n.getBoundingClientRect().top - was[i]; if (Math.abs(d) > .5) room.push([n, d]); });
      probe.remove();
    }
    const w = rect.width, h = rect.height;
    let away = false;
    if (into && host) { const r = host.getBoundingClientRect(); rect = { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2 }; if (!r.width || r.bottom < 0 || r.top > vh) away = true; }
    else if (!host || !w || rect.top + h < 8 || rect.top > vh - 8 || rect.left + w < 0 || rect.left > vw) away = true;
    if (away) room = [];

    /* yoʻl: markazdan markazga, S shaklidagi kubik */
    const s0 = typed ? 1 : .34, px = typed ? parseFloat(fs.paddingLeft) || 0 : 0, py = typed ? parseFloat(fs.paddingTop) || 0 : 0, pl = parseFloat(skin.paddingLeft || skin.padding) || 14, pt = parseFloat(skin.paddingTop || skin.padding) || 10;
    const line = parseFloat(fs.lineHeight) || 22, single = typed && !from.matches("textarea");
    const A = typed ? [clamp(f.left + px - pl, 6, Math.max(6, vw - w - 6)) + w / 2, (single ? f.top + f.height / 2 - line / 2 : f.top + py) - pt + h / 2] : [f.left + f.width / 2, f.top + f.height / 2];
    const D = away ? [clamp(A[0] + Math.min(120, vw * .16), w * .5, Math.max(w * .5, vw - w * .5)), -h * .5 - 16] : [rect.left + w / 2, rect.top + h / 2];
    const dx = D[0] - A[0], dy = D[1] - A[1], dist = Math.hypot(dx, dy), hor = Math.abs(dx) >= Math.abs(dy) * .8;
    const lift = clamp(dist * .2, 26, 130), sx = dx < 0 ? -1 : 1;
    const B = hor ? [A[0] + dx * .3, A[1] - lift] : [A[0] - sx * lift * .7, A[1] + dy * .34], C = hor ? [D[0] - dx * .36, D[1] + lift * .62] : [D[0] + sx * lift * .62, D[1] - dy * .36];
    const at = (u) => [0, 1].map((i) => (1 - u) ** 3 * A[i] + 3 * (1 - u) ** 2 * u * B[i] + 3 * (1 - u) * u * u * C[i] + u ** 3 * D[i]);
    const pts = [], N = 48; let len = 0;
    for (let i = 0; i <= N; i++) { const p = at(i / N); if (i) len += Math.hypot(p[0] - pts[i - 1].p[0], p[1] - pts[i - 1].p[1]); pts.push({ p, len }); }
    const along = (k) => { const L = k * len; let i = 1; while (i < N && pts[i].len < L) i++; const a = pts[i - 1], b = pts[i], v = b.len > a.len ? (L - a.len) / (b.len - a.len) : 0; return [mix(a.p[0], b.p[0], v), mix(a.p[1], b.p[1], v)]; };

    /* lenta izi: uchlari ingichka, ikki joyda buralib teskari yuzi koʻrinadi */
    const wide = clamp(dist * .015, 4, 10), M = 60, ed = [];
    for (let i = 0; i <= M; i++) {
      const k = i / M, a = along(Math.max(0, k - .01)), b = along(Math.min(1, k + .01)), c = along(k), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tw = Math.cos(Math.PI * (k * 2.15 + .2)), hw = wide * Math.pow(Math.sin(Math.PI * clamp(k * .97 + .015)), .7) * tw;
      ed.push([c[0] - (b[1] - a[1]) / l * hw, c[1] + (b[0] - a[0]) / l * hw, c[0] + (b[1] - a[1]) / l * hw * .7, c[1] - (b[0] - a[0]) / l * hw * .7, tw > 0]);
    }
    let faces = "", s = 0;
    for (let i = 1; i <= M; i++) if (i === M || ed[i][4] !== ed[s][4]) {
      const g = ed.slice(s, i + 1), z = (a) => a.map((n) => n.toFixed(1)).join(" ");
      faces += `<path d="M${g.map((e) => z([e[0], e[1]])).join("L")}L${g.reverse().map((e) => z([e[2], e[3]])).join("L")}Z" fill="url(#${ed[s][4] ? "dvf-a" : "dvf-b"})"/>`; s = i;
    }
    const rim = `<path d="M${ed.map((e) => `${e[0].toFixed(1)} ${e[1].toFixed(1)}`).join("L")}" fill="none" stroke="var(--in-rib,#FFE9CF)" stroke-width="1" opacity=".85"/>`;

    const lay = document.createElement("div"); lay.className = "dvf"; lay.setAttribute("aria-hidden", "true");
    const gv = `gradientUnits="userSpaceOnUse" x1="${A[0]}" y1="${A[1]}" x2="${D[0]}" y2="${D[1]}"`;
    lay.innerHTML = `<div class="dvf-win is-${hor ? "x" : "y"}"><div><svg width="${vw}" height="${vh}"><defs><linearGradient id="dvf-a" ${gv}><stop offset="0" class="dvf-r0"/><stop offset=".45" class="dvf-r1"/><stop offset="1" class="dvf-r0"/></linearGradient><linearGradient id="dvf-b" ${gv}><stop offset="0" class="dvf-r2"/><stop offset=".6" class="dvf-r0"/><stop offset="1" class="dvf-r2"/></linearGradient></defs>${faces}${rim}</svg></div></div>`;
    const msg = document.createElement("div"), bg = document.createElement("i");
    msg.className = probe.className + " dvf-msg"; if (html) msg.innerHTML = html; else msg.textContent = text;
    Object.assign(msg.style, { width: w + "px", height: h + "px", boxSizing: "border-box", font: skin.font, letterSpacing: skin.letterSpacing, color: skin.color, padding: skin.padding, borderRadius: skin.borderRadius, whiteSpace: skin.whiteSpace, textAlign: skin.textAlign });
    bg.style.background = skin.background; msg.prepend(bg); lay.append(msg); document.body.append(lay);

    /* vaqt: sekin koʻtariladi, tez uchadi, yumshoq qoʻnadi */
    const T = Math.round(clamp(400 + dist * .2, 440, 580)) + (away ? -40 : 0), TAIL = 200, ease = bez(.5, .02, .22, 1), K = 30, kf = [], head = [];
    for (let i = 0; i <= K; i++) {
      const v = i / K, k = ease(v), c = along(k), n = along(Math.min(1, k + .02)), hump = Math.sin(Math.PI * k);
      let sc = mix(s0, 1, S(v, 0, .42)) * (1 - .07 * hump), op = 1;
      if (typed) op = mix(.35, 1, S(v, 0, .1)); else op = S(v, 0, .16);
      if (into && !away) { sc *= mix(1, .08, S(v, .5, 1)); op *= 1 - S(v, .82, 1); }
      if (away) { sc *= mix(1, .72, S(v, .4, 1)); op *= 1 - S(v, .62, .98); }
      const rot = clamp(hor ? (n[1] - c[1]) * .3 * sx : (n[0] - c[0]) * .3, -4, 4) * hump;
      kf.push({ offset: v, opacity: op, transform: `translate3d(${(c[0] - w * sc / 2).toFixed(2)}px,${(c[1] - h * sc / 2).toFixed(2)}px,0) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})` });
      head.push(c[hor ? 0 : 1]);
    }
    const anim = [], play = (n, k, o) => { const a = n.animate(k, { fill: "both", ...o }); anim.push(a); return a; };
    const main = play(msg, kf, { duration: T });
    play(bg, [{ opacity: typed ? 0 : 1 }, { opacity: 1, offset: .3 }, { opacity: 1 }], { duration: T });
    // iz oynasi: tashqi qism suriladi, ichkisi teskari suriladi, lenta joyida qoladi (faqat transform)
    const win = lay.firstChild, dir = (hor ? dx : dy) < 0 ? -1 : 1, W = hor ? vw : vh, L = Math.abs(hor ? dx : dy) * .9, wk = [], ik = [], X = hor ? "X" : "Y", all = T + TAIL, sz = Math.max(60, L);
    win.style[hor ? "width" : "height"] = sz + "px"; win.firstChild.style.width = vw + "px"; win.firstChild.style.height = vh + "px";
    if (dir * (hor ? 1 : -1) < 0) win.style.webkitMaskImage = win.style.maskImage = `linear-gradient(${hor ? 270 : 180}deg,transparent,#000 45%,#000 96%,transparent)`;
    const put = (hd, o) => { const v = dir > 0 ? hd - sz : hd; wk.push({ offset: o, transform: `translate${X}(${v.toFixed(2)}px)` }); ik.push({ offset: o, transform: `translate${X}(${(-v).toFixed(2)}px)` }); };
    head.forEach((v, i) => put(v, i / K * T / all));
    const end = head[K]; for (let i = 1; i <= 6; i++) { const v = i / 6; put(end + dir * sz * (1 - (1 - v) ** 2), (T + TAIL * v) / all); }
    play(win, wk, { duration: all }); play(win.firstChild, ik, { duration: all });
    room.forEach(([n, d]) => play(n, [{ transform: "none" }, { transform: `translateY(${d}px)` }], { duration: Math.min(260, T * .55), delay: T * .4, easing: E.std }));
    if (real) { hold = real.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 6e4 }); anim.push(hold); }

    // uchish paytida sahifa surilsa, nishon bilan birga siljiydi
    const anchor = host || from, a0 = anchor.getBoundingClientRect();
    const follow = () => { if (landed || !anchor.isConnected) return; const r = anchor.getBoundingClientRect(); lay.style.transform = `translate3d(${r.left - a0.left}px,${r.top - a0.top}px,0)`; };
    addEventListener("scroll", follow, { passive: true, capture: true });
    let res, timer, gone = false;
    const me = { done: new Promise((r) => { res = r; }), finish() { touch(true); clean(); } };
    const touch = (quick) => {
      if (landed) return;
      clearTimeout(timer); land();
      if (hold) kill(hold);
      room.forEach(([n]) => n.getAnimations().forEach((a) => anim.includes(a) && kill(a)));
      msg.remove();
      if (!quick && !away && !into) { // qoʻndi: chetidan bir lahza nur oʻtadi
        const g = document.createElement("div"); g.className = "dvf-lit";
        Object.assign(g.style, { left: rect.left + "px", top: rect.top + "px", width: w + "px", height: h + "px", borderRadius: skin.borderRadius });
        lay.append(g); g.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 300, easing: "ease-out" });
        timer = setTimeout(clean, 310);
      } else timer = setTimeout(clean, TAIL);
    };
    const clean = () => { if (gone) return; gone = true; clearTimeout(timer); removeEventListener("scroll", follow, { capture: true }); anim.forEach(kill); lay.remove(); if (flight === me) flight = null; res(); };
    main.onfinish = () => touch(); timer = setTimeout(() => touch(), T + 250);
    flight = me;
    return me;
  }

  /* ================= 3. Balans raqami: odometr ================= */
  const counts = new WeakMap();
  function count(el, from, to, { format = fmt, unit, duration } = {}) {
    const prev = counts.get(el); if (prev) prev.finish();
    const A = String(format(from)), B = String(format(to)), keep = [...el.children].filter((n) => !n.matches(".odo,.vh"));
    if (unit && !keep.length) { const u = document.createElement("span"); u.className = "unit"; u.textContent = unit; keep.push(u); }
    const rest = () => el.replaceChildren(document.createTextNode(B), ...keep);
    if (calm() || A === B || !el.isConnected || !el.offsetWidth) { rest(); return { done: DONE, finish() {} }; }
    const up = to > from, big = up && to - from >= Math.max(1, from) * .04, D = duration || (big ? 700 : 320);
    el.replaceChildren(document.createTextNode(A), ...keep);
    const rg = document.createRange(), right = () => { rg.selectNodeContents(el.firstChild.nodeType === 3 ? el.firstChild : el.querySelector(".odo")); return rg.getBoundingClientRect().right; };
    const r0 = right();
    const esc = (c) => c.replace(/[&<]/g, (x) => ({ "&": "&amp;", "<": "&lt;" })[x]);
    let out = "", cols = [];
    const dg = (c) => c !== undefined && /\d/.test(c);
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i], a = A[A.length - (B.length - i)];
      if (a === b || !dg(b)) { out = esc(b) + out; continue; }
      let row = [];
      if (!dg(a)) row = ["", b]; else for (let v = +a; ; v = (v + (up ? 1 : 9)) % 10) { row.push(v); if (v === +b) break; }
      const n = row.length; if (!up) row.reverse();
      cols.unshift({ n });
      out = `<span class="odo-c"><s>${b}</s><i>${row.map((v) => `<b>${v === "" ? "&nbsp;" : v}</b>`).join("")}</i></span>` + out;
    }
    const say = document.createElement("span"); say.className = "vh"; say.textContent = B; // ekran oʻqigich faqat natijani eshitadi
    const odo = document.createElement("span"); odo.className = "odo is-roll"; odo.setAttribute("aria-hidden", "true"); odo.innerHTML = out;
    if (big) odo.insertAdjacentHTML("beforeend", `<span class="odo-l"><i>${esc(B)}</i></span>`);
    el.replaceChildren(odo, say, ...keep);
    const label = el.getAttribute("aria-label"); el.setAttribute("aria-label", B + (keep[0] ? " " + keep[0].textContent.trim() : ""));
    const anim = [], play = (n, k, o) => { const a = n.animate(k, { fill: "both", ...o }); anim.push(a); return a; };
    const st = [...odo.querySelectorAll(".odo-c>i")];
    let last = 0;
    st.forEach((n, i) => {
      const k = cols.length > 1 ? i / (cols.length - 1) : 1, d = D * (.62 + .38 * k), far = `translateY(${(-(cols[i].n - 1) / cols[i].n * 100).toFixed(3)}%)`, z = "translateY(0%)";
      last = Math.max(last, d);
      play(n, up ? [{ transform: z }, { transform: far }] : [{ transform: far }, { transform: z }], { duration: d, easing: big ? "cubic-bezier(.35,.1,.1,1)" : "cubic-bezier(.3,.3,.1,1)" });
    });
    const pad = parseFloat(getComputedStyle(odo).paddingRight) || 0, sh = r0 - (odo.getBoundingClientRect().right - pad);
    if (Math.abs(sh) > .75) [odo, ...keep].forEach((n) => { if (n !== odo) n.classList.add("odo-u"); play(n, [{ transform: `translateX(${sh}px)` }, { transform: "none" }], { duration: D * .6, easing: E.std }); });
    if (big) { // raqamlar chapdan oʻngga joyiga tushadi, ortidan nur oʻtadi
      const l = odo.lastElementChild, o = { duration: D * .75, delay: D * .4, easing: E.rib };
      play(l, [{ transform: "translateX(-100%)" }, { transform: "translateX(100%)" }], o); play(l.firstChild, [{ transform: "translateX(100%)" }, { transform: "translateX(-100%)" }], o);
      last = Math.max(last, D * 1.15);
    }
    let res, end = false;
    const me = { done: new Promise((r) => { res = r; }), finish() { if (end) return; end = true; clearTimeout(tm); anim.forEach(kill); keep.forEach((n) => n.classList.remove("odo-u")); rest(); label === null ? el.removeAttribute("aria-label") : el.setAttribute("aria-label", label); counts.delete(el); res(); } };
    const tm = setTimeout(me.finish, last + 20);
    counts.set(el, me);
    return me;
  }

  /* ================= 4. Xabar yoʻli va holat ================= */
  const mark = (el, k, o) => el.animate(k, { pseudoElement: "::before", ...o });
  /** Oldingi bosqichdan nur chiziq boʻylab tushadi, yetgan zahoti `i` bosqich belgisi chiqadi. */
  async function journey(list, i, { state, time, text } = {}) {
    const li = list.children[i], pr = list.children[i - 1]; if (!li) return;
    const tok = li.dvTok = {}, done = () => {
      li.classList.remove("is-next", "is-wait", "is-bad", "is-ok");
      const s = state === undefined ? (i === list.children.length - 1 ? "ok" : "") : state; if (s) li.classList.add("is-" + s);
      if (time) { let t = li.querySelector("time"); if (!t) { t = document.createElement("time"); li.querySelector("b").after(t); } t.textContent = time; }
      if (text) { let p = li.querySelector("p"); if (!p) { p = document.createElement("p"); li.append(p); } p.textContent = text; }
    };
    if (calm() || !li.offsetParent) return done();
    const bit = (n, c) => { const e = document.createElement("span"); e.className = c; e.setAttribute("aria-hidden", "true"); n.append(e); return e; };
    const rest = [...list.children].slice(i + 1), was = () => rest.map((n) => n.getBoundingClientRect().top);
    let junk = [];
    if (pr) {
      const a = bit(pr, "dvj"), b = bit(pr, "dvj-l"), H = pr.offsetHeight, o = { duration: 280, easing: E.rib, fill: "both" };
      junk = [a, b];
      const z = a.animate([{ transform: "scaleY(0)" }, { transform: "none" }], o);
      b.animate([{ transform: `translateY(-${H}px)`, clipPath: `inset(${H}px 0 0 0)` }, { transform: "none", clipPath: "inset(0 0 0 0)" }], o);
      await over(z, 280);
      if (li.dvTok !== tok) { junk.forEach((n) => n.remove()); return; }
      b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "both" });
    }
    const t0 = was(); done(); const t1 = was();
    // yangi satr qoʻshilsa, pastdagi bosqichlar sakramaydi
    rest.forEach((n, k) => { const d = t0[k] - t1[k]; if (Math.abs(d) > .5) n.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 220, easing: E.std }); });
    const ring = bit(li, "dvj-m"); junk.push(ring);
    ring.animate([{ opacity: .9, transform: "scale(.7)" }, { opacity: 0, transform: "scale(1.55)" }], { duration: 300, easing: E.out });
    const m = mark(li, [{ transform: "scale(.4)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, easing: E.out });
    li.querySelectorAll("b,time,p").forEach((n) => n.animate([{ opacity: .45 }, { opacity: 1 }], { duration: 200 }));
    setTimeout(() => junk.forEach((n) => n.remove()), 300);
    await over(m, 220);
  }
  /** Kutilmoqda dan Yetdi ga: soat mili oxirigacha buriladi, oʻrnida belgi chiqadi. */
  async function status(el, to = "ok", text = { ok: "Yetdi", bad: "Xato", wait: "Kutilmoqda" }[to]) {
    const tok = el.dvTok = {}, set = () => { el.classList.remove("st-ok", "st-wait", "st-bad"); if (to) el.classList.add("st-" + to); if (text) el.textContent = text; };
    if (calm() || !el.offsetParent) return set();
    await over(mark(el, [{ transform: "none", opacity: 1 }, { transform: "rotate(120deg) scale(.7)", opacity: 0 }], { duration: 120, easing: E.in, fill: "forwards" }), 120);
    if (el.dvTok !== tok) return;
    el.getAnimations({ subtree: true }).forEach(kill); set();
    el.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 180 });
    await over(mark(el, [{ transform: "scale(.4)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 180, easing: E.out }), 180);
  }

  /* ================= 5. Ochilish va yopilish ================= */
  const kind = (el) => (el.matches(".drawer,.dialog") ? "over" : el.matches(".menu") ? "menu" : "fold");
  const scrimOf = (el, o) => (o.scrim === undefined ? document.querySelector(".scrim") : o.scrim);
  const settle = (el, ms) => calm() ? DONE : new Promise((r) => { const t = setTimeout(f, ms + 60); function f(e) { if (e && e.target !== el) return; clearTimeout(t); el.removeEventListener("transitionend", f); r(); } el.addEventListener("transitionend", f); });
  /** Boʻlim ochilishi. Yarim yoʻlda qayta bosilsa, turgan joyidan orqaga qaytadi. */
  function fold(el, show) {
    const run = el.dvFold, h0 = el.hidden ? 0 : el.offsetHeight, now = run ? getComputedStyle(el) : null, op = now ? +now.opacity : el.hidden ? 0 : 1, m0 = now ? [now.marginTop, now.marginBottom] : null;
    if (run) { el.dvFold = null; kill(run); } else if (el.hidden === !show) return DONE;
    if (calm()) { el.hidden = !show; return DONE; }
    el.hidden = false;
    const cs = getComputedStyle(el), full = [cs.marginTop, cs.marginBottom], H = el.offsetHeight, z = { height: "0px", marginTop: "0px", marginBottom: "0px", opacity: 0, overflow: "clip" }, a = { height: H + "px", marginTop: full[0], marginBottom: full[1], opacity: 1, overflow: "clip" };
    const cur = run ? { height: h0 + "px", marginTop: m0[0], marginBottom: m0[1], opacity: op, overflow: "clip" } : show ? z : a, ms = show ? 240 : 180;
    const n = el.dvFold = el.animate([cur, show ? a : z], { duration: ms, easing: show ? E.std : "cubic-bezier(.4,0,.2,1)", fill: "both" });
    return over(n, ms).then(() => { if (el.dvFold !== n) return; el.dvFold = null; el.hidden = !show; kill(n); });
  }
  /** open(el) / close(el): .drawer va .dialog (scrim bilan), .menu, boshqa hammasi balandlik bilan ochiladi. trigger berilsa aria-expanded ham yangilanadi. */
  function open(el, o = {}) {
    if (o.trigger) o.trigger.setAttribute("aria-expanded", "true");
    const k = kind(el);
    if (k === "fold") return fold(el, true);
    if (k === "menu") { if (el.dvOut) { const a = el.dvOut; el.dvOut = null; kill(a); } el.hidden = false; return DONE; }
    const s = scrimOf(el, o); el.hidden = false; if (s) s.hidden = false; void el.offsetWidth;
    if (s) s.classList.add("is-open"); el.classList.add("is-open");
    return settle(el, 300);
  }
  function close(el, o = {}) {
    if (o.trigger) o.trigger.setAttribute("aria-expanded", "false");
    const k = kind(el);
    if (k === "fold") return fold(el, false);
    if (k === "menu") {
      if (el.hidden || el.dvOut) return DONE; if (calm()) { el.hidden = true; return DONE; }
      const a = el.dvOut = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-3px) scale(.985)" }], { duration: 110, easing: "ease-in", fill: "both" });
      return over(a, 110).then(() => { if (el.dvOut !== a) return; el.dvOut = null; el.hidden = true; kill(a); });
    }
    const s = scrimOf(el, o); if (s) s.classList.remove("is-open"); el.classList.remove("is-open");
    return settle(el, 200);
  }
  /** Yon menyuni yigʻish: sahifa bir marta joylashadi, keyin faqat siljiydi. */
  function mini(shell, on) {
    const main = shell.querySelector(".main"), side = shell.querySelector(".side"), a = main.getBoundingClientRect().left;
    shell.classList.toggle("is-mini", on);
    if (calm() || !side) return DONE;
    const d = a - main.getBoundingClientRect().left; if (!d) return DONE;
    side.querySelectorAll(".nav-i>span,.nav-sub,.dvl-t,.proj-t,.side-bal,.me .li-t").forEach((n) => n.offsetWidth && n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, fill: "backwards" }));
    return over(main.animate([{ transform: `translateX(${d}px)` }, { transform: "none" }], { duration: 240, easing: E.std }), 240);
  }

  /* ================= 6. Mayda javoblar ================= */
  /** Ekran almashdi: juda qisqa ochilish, hech narsa uchib kelmaydi. */
  const swap = (el) => (calm() || !el ? DONE : over(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" }), 150));
  /** Tanlangan boʻlim belgisi (tab, telefon menyusi, menyu ipi) eskisidan yangisiga suriladi. Avval aria-selected/aria-current almashadi, keyin chaqiriladi. */
  function glide(a, b) {
    if (calm() || !a || !b || a === b || !a.offsetParent || !b.offsetParent) return DONE;
    const p = b.matches(".tab") ? "::after" : "::before", x = a.getBoundingClientRect(), y = b.getBoundingClientRect(), dx = p === "::before" && !b.matches(".tb") ? 0 : x.left + x.width / 2 - y.left - y.width / 2, dy = x.top - y.top;
    if (Math.abs(dy) > 260) return DONE;
    return over(b.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { pseudoElement: p, duration: 240, easing: E.std }), 240);
  }
  let voice = null;
  const say = (t) => { if (!voice) { voice = document.createElement("div"); voice.className = "vh"; voice.setAttribute("aria-live", "polite"); document.body.append(voice); } voice.textContent = ""; setTimeout(() => { voice.textContent = t; }, 30); };
  /** Nusxalandi: ikon galochkaga aylanadi, 1.6 soniyadan keyin oʻzi qaytadi. */
  function copied(btn, { label = "Nusxalandi", ms = 1600 } = {}) {
    if (btn.dvBack) btn.dvBack(true);
    const use = btn.querySelector("use"), svg = use && use.closest("svg"), old = use && use.getAttribute("href"), txt = [...btn.childNodes].reverse().find((n) => n.nodeType === 3 && n.data.trim()) || btn.querySelector("span:not(.vh)"), was = txt && txt.textContent, tip = btn.dataset.tip, aria = btn.getAttribute("aria-label"), w = btn.offsetWidth;
    if (txt) { btn.style.minWidth = w + "px"; txt.textContent = label; }
    if (use) use.setAttribute("href", "#i-check");
    if (tip) btn.dataset.tip = label; if (aria) btn.setAttribute("aria-label", label);
    btn.classList.add("is-done"); say(label);
    if (!calm() && svg) svg.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 220, easing: E.rib });
    const back = (now) => {
      clearTimeout(tm); btn.dvBack = null; btn.classList.remove("is-done");
      if (use) use.setAttribute("href", old); if (txt) { txt.textContent = was; btn.style.minWidth = ""; if (!btn.getAttribute("style")) btn.removeAttribute("style"); }
      if (tip) btn.dataset.tip = tip; if (aria) btn.setAttribute("aria-label", aria);
      if (!now && !calm() && svg) svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
    };
    const tm = setTimeout(back, ms, false); btn.dvBack = back;
  }

  window.DV_MOTION = { intro, sendFlight, count, journey, status, open, close, fold, mini, swap, glide, copied, calm };
})();
