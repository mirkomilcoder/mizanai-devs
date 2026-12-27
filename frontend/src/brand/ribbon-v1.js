/* MIZAN lentasi: logo, kirish animatsiyasi va bosh ekran belgisi bitta geometriyadan.
   Koordinatalar brend taxtasidan olingan (brand/mizan-brand-board.png). Fayl nomida versiya bor
   (/static/brand/ uzoq keshlanadi): mazmuni o'zgarsa, nomdagi raqam ham oshiriladi. */
(() => {
  // Each strand is a strip between two edges. `k` is the light on the metal at each station (0 dark, 1 bright).
  const STRANDS = [
    { id: "tail", z: 0, u0: .55, u1: .95, dim: .34,
      a: [[1480,468],[1560,560],[1680,655],[1850,716]], b: [[1425,605],[1520,655],[1690,697],[1850,718]], k: [.12,.2,.3,.2] },
    { id: "legR", z: 1, u0: .72, u1: 1,
      a: [[1640,107],[1690,102],[1742,121],[1796,182],[1840,275],[1888,415],[1940,580],[1993,742]], b: [[1600,190],[1572,262],[1602,318],[1680,430],[1740,538],[1800,640],[1880,728],[1984,746]], k: [.7,.34,.2,.3,.42,.3,.46,1] },
    { id: "legL", z: 2, u0: 0, u1: .34,
      a: [[60,742],[132,640],[218,513],[302,388],[384,265],[472,158],[560,92],[640,70],[760,95],[880,200]],
      b: [[272,746],[396,698],[482,606],[562,498],[652,386],[762,291],[872,250],[912,246],[914,247],[916,248]], k: [.5,.08,.05,.16,.5,.56,.3,.1,.04,.02] },
    { id: "band", z: 3, u0: .28, u1: .56,
      a: [[588,82],[640,70],[760,95],[880,200],[1000,350],[1078,440],[1130,458]], b: [[590,80],[722,48],[872,72],[1050,180],[1180,280],[1238,328],[1275,352]], k: [.95,.42,.34,.88,.34,.14,.42] },
    { id: "lip", z: 4, u0: .3, u1: .52,
      a: [[742,461],[850,440],[965,446],[1108,458]], b: [[742,463],[872,470],[1010,490],[1132,456]], k: [.55,.7,.6,1] },
    { id: "sweep", z: 5, u0: .06, u1: .8,
      a: [[272,746],[410,692],[520,572],[640,503],[750,461],[870,470],[1010,490],[1130,455],[1270,352],[1420,212],[1550,130],[1645,105],[1712,106]],
      b: [[345,743],[450,702],[560,612],[655,528],[762,462],[900,500],[1060,630],[1250,722],[1400,625],[1500,440],[1572,250],[1630,160],[1712,108]], k: [1,.72,.4,.5,.85,.26,.2,.4,.12,.05,.08,.34,.9] },
  ];
  const BOX = [40, 30, 1975, 736]; // x, y, w, h of the mark

  const cr = (p, t) => { // Catmull-Rom through points, t in 0..1
    const n = p.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), u = f - i;
    const g = (j) => p[Math.max(0, Math.min(n, j))], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    const q = (x) => .5 * (2 * b[x] + (c[x] - a[x]) * u + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * u * u + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * u * u * u);
    return [q(0), q(1)];
  };
  const cr1 = (k, t) => cr(k.map((v) => [v, 0]), t)[0];
  const toPath = (p, start = "M") => { // Catmull-Rom to cubic Béziers
    const g = (j) => p[Math.max(0, Math.min(p.length - 1, j))], r = (v) => Math.round(v * 10) / 10;
    let s = `${start}${r(p[0][0])} ${r(p[0][1])}`;
    for (let i = 0; i < p.length - 1; i++) {
      const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
      s += `C${r(b[0] + (c[0] - a[0]) / 6)} ${r(b[1] + (c[1] - a[1]) / 6)} ${r(c[0] - (d[0] - b[0]) / 6)} ${r(c[1] - (d[1] - b[1]) / 6)} ${r(c[0])} ${r(c[1])}`;
    }
    return s;
  };

  // Titanium to champagne ramp, dark to light
  const RAMP = [[0, [15, 15, 16]], [.18, [38, 36, 35]], [.4, [74, 68, 63]], [.62, [134, 119, 104]], [.82, [208, 185, 158]], [1, [255, 236, 210]]];
  const metal = (v) => {
    v = Math.max(0, Math.min(1, v));
    for (let i = 1; i < RAMP.length; i++) if (v <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], f = (v - a) / (b - a);
      return ca.map((x, j) => Math.round(x + (cb[j] - x) * f));
    }
    return RAMP[RAMP.length - 1][1];
  };

  let uid = 0;
  /** The sculptural mark as SVG: used in the header, as the fallback for WebGL, and as a brand file. */
  const metalSVG = ({ cls = "", edge = 5 } = {}) => {
    const id = `rb${++uid}`;
    let defs = "", body = "";
    for (const s of STRANDS) {
      const mid = (i) => [(s.a[i][0] + s.b[i][0]) / 2, (s.a[i][1] + s.b[i][1]) / 2], n = s.a.length, p0 = mid(0), p1 = mid(n - 1);
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = dx * dx + dy * dy;
      let last = -1;
      const stops = s.k.map((k, i) => { // station light projected on the strand axis
        const m = mid(i), o = Math.max(last + .004, Math.min(1, ((m[0] - p0[0]) * dx + (m[1] - p0[1]) * dy) / len));
        last = o;
        return `<stop offset="${o.toFixed(3)}" stop-color="rgb(${metal(k)})"/>`;
      }).join("");
      defs += `<linearGradient id="${id}${s.id}" gradientUnits="userSpaceOnUse" x1="${p0[0]}" y1="${p0[1]}" x2="${p1[0]}" y2="${p1[1]}">${stops}</linearGradient>`;
      const d = `${toPath(s.a)}${toPath([...s.b].reverse(), "L")}Z`;
      body += `<path d="${d}" fill="url(#${id}${s.id})"${s.dim ? ` opacity="${s.dim}"` : ""}/>`;
      if (!s.dim) body += `<path d="${toPath(s.a)}${toPath(s.b)}" fill="none" stroke="#FFE9CF" stroke-width="${edge}" stroke-linecap="round" opacity=".88"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="${BOX.join(" ")}" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
  };

  // Small mark for 16 to 32 px: two solids, one gap, no thin tail. viewBox 0 0 1472 580
  const SMALL = "M0 577 330 95C378 25 460 0 560 0 650 0 715 28 768 80L905 212C862 262 810 330 752 350L560 160 330 487C292 542 248 577 180 577ZM470 430C540 455 640 460 720 440 800 420 850 370 900 310L1050 130C1100 75 1150 51 1215 51 1290 51 1335 85 1360 160L1472 577H1360C1310 577 1285 550 1265 500L1170 250 1020 440C960 525 890 577 800 577 660 577 590 480 470 430Z";
  // Wordmark, cap height 68, A without a crossbar
  const WORD = "M0 0H14L54 46 94 0H108V68H95V19L58 61H50L13 19V68H0ZM164 0H177V68H164ZM232 0H304V11L252 55.5H304V68H232V57L284 12.5H232ZM390 0H404L447 68H432L397 12 362 68H347ZM498 0H511L571 48V0H584V68H572L511 19V68H498Z";

  const smallSVG = (color = "currentColor", cls = "") => `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 1472 578" aria-hidden="true"><path fill="${color}" d="${SMALL}"/></svg>`;
  const wordSVG = (color = "currentColor", cls = "") => `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 584 68" aria-hidden="true"><path fill="${color}" d="${WORD}"/></svg>`;
  /* ---------- WebGL ribbon: one context, used by the loader and the empty chat ----------
     The mesh is uploaded once. Every frame only changes a few uniforms, so the animation costs the CPU nothing.
     Edges are smoothed analytically: the shader knows the distance to the edge in device pixels. */
  const VS = `attribute vec4 m;attribute vec4 w;attribute vec4 l;
uniform vec4 v;uniform float px,head,time,air,pad;
varying vec4 A;varying vec4 B;
float ez(float x){x=clamp(x,0.,1.);return x*x*x*(x*(x*6.-15.)+10.);}
void main(){
 float u=l.x,open=ez((head-u)/.55),side=w.z;
 vec2 p=m.xy;
 p.y+=(1.-open)*(54.*sin(u*7.-time*2.4)+20.*sin(u*13.-time*3.1))+air*4.*sin(time*.9+u*5.5);
 float hw=w.x*open*px,s=w.y;
 p+=m.zw*side*(w.x*open+pad/(s*px));
 A=vec4(side*(hw*s+pad),hw*s,u,l.y+air*.05*sin(time*.8+u*7.));
 B=vec4(l.z*px*s,l.w,w.w,open);
 gl_Position=vec4((p*v.xy+v.zw)*vec2(1.,-1.),0.,1.);}`;
  // A = distance across in px, half width in px, place along the ribbon, light. B = px to the nearer end, grain coordinate, strength, openness
  const FS = `precision highp float;varying vec4 A;varying vec4 B;uniform float sweep,dpr;uniform sampler2D n;
vec3 ramp(float v){vec3 c=mix(vec3(.058,.058,.064),vec3(.149,.141,.137),smoothstep(0.,.18,v));c=mix(c,vec3(.29,.267,.247),smoothstep(.18,.4,v));c=mix(c,vec3(.525,.467,.408),smoothstep(.4,.62,v));c=mix(c,vec3(.815,.725,.62),smoothstep(.62,.82,v));return mix(c,vec3(1.,.925,.823),smoothstep(.82,1.,v));}
void main(){
 float d=A.y-abs(A.x),cov=clamp(d+.5,0.,1.)*min(1.,A.y*2.)*clamp(B.x+.5,0.,1.);
 float c=clamp(A.x/max(A.y,.5)*.5+.5,0.,1.),arc=sin(3.14159*c);
 float g=texture2D(n,vec2(B.y,c*.9)).r-.5;
 float lit=A.w*(.9+.18*arc)+g*.34*(.25+A.w)*B.w;
 float q=A.z-sweep;lit+=.4*exp(-q*q*70.)*(.35+.65*arc);
 lit=mix(.85,lit,B.w);
 vec3 col=ramp(clamp(lit,0.,1.)),e=vec3(1.,.914,.812);
 col=mix(col,e,(1.-smoothstep(.5*dpr,1.5*dpr,d))*(.62+.3*A.w));
 col+=e*exp(-max(d,0.)/(5.*dpr))*.22*(.2+.8*A.w);
 col+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
 float al=cov*B.z;
 gl_FragColor=vec4(clamp(col,0.,1.)*al,al);}`;
  const N = 180;
  class Ribbon {
    constructor(canvas) {
      this.c = canvas;
      const gl = this.gl = canvas.getContext("webgl", { alpha: true, antialias: true, depth: false, stencil: false, premultipliedAlpha: true });
      if (!gl) throw new Error("no webgl");
      const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error("ribbon shader");
      gl.useProgram(pr);
      const V = [], I = [];
      for (const s of STRANDS) {
        const st = [], len0 = V.length / 12;
        let len = 0;
        for (let i = 0; i <= N; i++) {
          const t = i / N, a = cr(s.a, t), b = cr(s.b, t), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (i) len += Math.hypot(m[0] - st[i - 1].m[0], m[1] - st[i - 1].m[1]);
          st.push({ m, h, d: h > 3 ? [(b[0] - a[0]) / h, (b[1] - a[1]) / h] : null, k: Math.max(0, cr1(s.k, t)), g: len, u: s.u0 + (s.u1 - s.u0) * t });
        }
        st.forEach((p, i) => { // where the ribbon pinches to a point, borrow the direction from its neighbour
          for (let j = 1; !p.d && j <= N; j++) p.d = (st[i + j] && st[i + j].d) || (st[i - j] && st[i - j].d) || null;
        });
        st.forEach((p, i) => {
          const q = st[Math.min(N, i + 1)].m, r = st[Math.max(0, i - 1)].m, tl = Math.hypot(q[0] - r[0], q[1] - r[1]) || 1;
          const sn = Math.max(.3, Math.abs(((q[0] - r[0]) * p.d[1] - (q[1] - r[1]) * p.d[0]) / tl));
          for (const side of [-1, 1]) V.push(p.m[0] - BOX[0] - BOX[2] / 2, p.m[1] - BOX[1] - BOX[3] / 2, p.d[0], p.d[1], p.h / 2, sn, side, s.dim || 1, p.u, p.k, Math.min(p.g, len - p.g), p.g / 2600 + s.z * .17);
          if (i < N) { const o = len0 + i * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
        });
      }
      this.count = I.length;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
      ["m", "w", "l"].forEach((n, i) => { const l = gl.getAttribLocation(pr, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); });
      this.u = Object.fromEntries(["v", "px", "head", "time", "air", "pad", "sweep", "dpr"].map((n) => [n, gl.getUniformLocation(pr, n)]));
      // Brushed metal: long streaks in a small mip-mapped texture, so fine lines blur instead of flickering
      const S = 128, T = new Uint8Array(S * S), rnd = ((x) => () => ((x = (x * 16807) % 2147483647) / 2147483647))(7);
      for (let y = 0; y < S; y++) { let v = rnd(); const base = rnd(); for (let x = 0; x < S * 2; x++) { v += (rnd() - .5) * .16 - (v - base) * .06; T[y * S + (x % S)] = 255 * Math.max(0, Math.min(1, .5 + (v - .5) * .8)); } }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, S, S, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, T); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      this.w = this.h = 0; this.dpr = 2;
    }
    /** Size in CSS px; `zoom` is how much the page scales the phone. Reallocates only when the size really changed. */
    size(w, h, zoom = 1) {
      const d = this.dpr = Math.max(1.5, Math.min(2.5, (window.devicePixelRatio || 1) * zoom)), W = Math.round(w * d), H = Math.round(h * d);
      if (this.w === W && this.h === H) return;
      this.w = this.c.width = W; this.h = this.c.height = H;
    }
    /** form 0 = nothing yet, 1 = the finished M. A thread runs ahead, the ribbon opens behind it. */
    draw({ form = 1, time = 0, sweep = -2, air = 0, width = .64 }) {
      const { gl, u } = this, k = (this.w * width) / BOX[2];
      if (!this.w) return;
      gl.viewport(0, 0, this.w, this.h); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(u.v, (2 * k) / this.w, (2 * k) / this.h, 0, 0);
      gl.uniform1f(u.px, k); gl.uniform1f(u.head, form * 1.56); gl.uniform1f(u.time, time); gl.uniform1f(u.air, air); gl.uniform1f(u.pad, 1.5);
      gl.uniform1f(u.sweep, sweep); gl.uniform1f(u.dpr, this.dpr);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
  }
  /* ---------- bitta lenta: kirish animatsiyasidan bosh ekrangacha ----------
     Bitta WebGL kontekst va bitta soat: yuklanishdagi lenta bosh ekrandagi joyiga uchib o'tadi,
     qayta boshlanmaydi, o'lchami sakramaydi, bir kadr ham bo'sh qolmaydi. */
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => root.dataset.motion === "lite" || (root.dataset.motion !== "pro" && reduced.matches);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const rb = {
    c: null, r: null, bad: false, t: 0, on: false, paused: false, glint: -9, speed: 1, rest: Infinity, tick: null,
    LEN: 1.2, // M to'liq ochilguncha, soniya
    get() {
      if (this.bad) return null;
      if (!this.r) {
        try {
          this.c = document.createElement("canvas");
          this.c.setAttribute("aria-hidden", "true");
          this.r = new Ribbon(this.c);
          this.c.addEventListener("webglcontextlost", () => {
            this.bad = true;
            this.r = null;
            const box = this.c.parentNode;
            if (box) box.innerHTML = metalSVG();
          });
        } catch (e) {
          this.bad = true;
          return null;
        }
      }
      return this.r;
    },
    /** Tuvalni qutiga qo'yish: o'sha vazifaning o'zida chiziladi, bo'sh kadr bo'lmaydi. */
    put(box) {
      if (this.c.parentNode !== box) box.replaceChildren(this.c);
      this.r.size(box.offsetWidth || innerWidth, 210);
      this.paint();
    },
    paint() {
      const t = this.t, x = Math.min(1, t / this.LEN), S = (a, b) => { const v = clamp((t - a) / (b - a)); return v * v * (3 - 2 * v); }, g = t - this.glint;
      this.r.draw({
        form: .5 - .5 * Math.cos(Math.PI * Math.pow(x, .92)),
        time: t,
        air: S(1.1, 2.6) * (this.rest === Infinity ? 1 : 1 - S(this.rest, this.rest + 2.5)),
        sweep: g < 2.4 ? -.35 + g * .75 : -.35 + S(.35, 2.1) * 1.75,
      });
    },
    run() {
      if (this.on || this.paused) return;
      this.on = true;
      let last = 0;
      const f = (now) => {
        if (!this.r || this.paused || !this.c.isConnected || this.t > this.rest + 2.6) { this.on = false; return; }
        // sekin kadr harakatni sakratmaydi, faqat kechiktiradi
        this.t += last ? Math.min(.034, (now - last) / 1000) * this.speed : 0;
        last = now;
        this.paint();
        if (this.tick) this.tick(this.t);
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    },
    /** Yashirin ekranda chizilmaydi (batareya); qaytilganda davom etadi. */
    pause(on) {
      this.paused = on;
      if (!on && this.r && this.c.isConnected && this.t < this.rest + 2.6) this.run();
    },
  };
  /** Bosh ekrandagi lenta. LITE yoki WebGL yo'q bo'lsa — tinch metall belgi. */
  function hero(box) {
    if (calm() || !rb.get()) { box.innerHTML = metalSVG(); return; }
    if (!rb.on && rb.t < 2.6) rb.t = 2.6;
    rb.rest = rb.t + 6;
    rb.put(box);
    rb.run();
  }
  /** Bosilganda lenta ustidan yorug'lik o'tadi. */
  function glint() {
    if (!rb.r || calm()) return;
    rb.glint = rb.t;
    rb.rest = rb.t + 3;
    rb.run();
  }

  /* ---------- kirish ---------- */
  const IOS = "cubic-bezier(.4,0,.1,1)", OUT = "cubic-bezier(.16,1,.3,1)";
  const sp = document.getElementById("splash");
  let again = false;
  try { again = localStorage.getItem("mizan.splash") === "1"; localStorage.setItem("mizan.splash", "1"); } catch (e) { /* xususiy rejim */ }
  const still = calm();
  let ready = false, over = !sp, word = false, target = null, shown = [], done = null;
  const wm = sp && sp.querySelector(".wm"), fly = sp && sp.querySelector(".fly"), veil = sp && sp.querySelector(".veil");
  if (wm) wm.innerHTML = `${wordSVG("#F1E7D9")}<span>Intelligence in every detail</span>`;
  const mk = document.querySelector("#tab-chat .mk");
  if (mk) mk.innerHTML = smallSVG();
  const showWord = () => { if (!word && wm) { word = true; wm.classList.add("on"); } };
  function end() {
    if (over || !ready) return;
    over = true;
    rb.tick = null;
    rb.speed = rb.t < 1 ? 1.7 : 1; // ochilib ulgurmagan bo'lsa uchish davomida ochiladi
    setTimeout(() => { rb.speed = 1; }, 700);
    sp.style.pointerEvents = "none";
    const box = target && target.isConnected && target.offsetParent ? target : null;
    const land = () => {
      if (box && box.isConnected) hero(box);
      sp.remove();
      if (done) done();
    };
    if (still || !sp.animate) return land();
    const fwd = { fill: "forwards", easing: IOS };
    // Shu yerdan boshlab faqat shaffoflik va siljish: brauzer tayyor qatlamlarni suradi, hech narsa qayta chizilmaydi
    wm.animate([{ opacity: word ? 1 : 0, transform: "none" }, { opacity: 0, transform: "translate3d(0,-10px,0)" }], { duration: 200, ...fwd });
    veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: again ? 220 : 420, delay: again ? 0 : 90, ...fwd });
    shown.forEach((n, i) => n && n.animate && n.animate([{ opacity: 0, transform: "translate3d(0,12px,0)" }, { opacity: 1, transform: "none" }], { duration: again ? 280 : 420, delay: again ? Math.min(i, 9) * 18 : 140 + Math.min(i, 9) * 32, easing: OUT, fill: "backwards" }));
    if (box) {
      const a = fly.getBoundingClientRect(), b = box.getBoundingClientRect();
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      fly.animate([{ transform: "translate3d(0,0,0) scale(1.08)" }, { transform: `translate3d(0,${dy}px,0) scale(1)` }], { duration: again ? 460 : 640, ...fwd }).onfinish = land;
    } else fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, ...fwd }).onfinish = () => setTimeout(land, 260);
  }
  if (sp) {
    const r = still ? null : rb.get();
    if (r) {
      // Ilova tayyor bo'lishi bilan ochiladi: lenta joyiga uchib ketayotib to'liq yoyiladi, odam
      // animatsiyani kutmaydi. Birinchi kirishda belgi bir lahza ko'proq turadi
      const from = again ? .2 : .5;
      rb.speed = again ? 1.7 : 1.4;
      rb.put(fly);
      let next = 4;
      rb.tick = (t) => {
        if (t > .1 && !again) showWord();
        if (t > from) end();
        // javob kechiksa: so'z chiqadi va lenta ustidan vaqti-vaqti bilan yorug'lik o'tib turadi
        if (!over && t > 2) showWord();
        if (!over && t > 1.6) rb.speed = 1;
        if (!over && t > next) { rb.glint = t; next = t + 3.2; }
      };
      sp.addEventListener("click", () => { rb.speed = 2.6; });
      requestAnimationFrame(() => rb.run());
    } else {
      fly.innerHTML = metalSVG();
      showWord();
    }
  }
  /** Ilova tayyor: `box` — lenta uchadigan joy, `nodes` — ketma-ket paydo bo'ladigan qismlar. */
  function finish(box, nodes, cb) {
    ready = true;
    target = box;
    shown = nodes || [];
    done = cb;
    if (!sp || over) { if (cb) cb(); return; }
    if (!rb.on || still || rb.t > (again ? .2 : .5)) end();
    // yashirin oynada (requestAnimationFrame to'xtagan) kirish osilib qolmasin
    setTimeout(end, 2600);
  }
  // Tanishtiruv sahifasi: belgi va lenta skriptsiz sahifaga shu yerdan qo'yiladi
  document.querySelectorAll("[data-mk]").forEach((n) => { n.innerHTML = smallSVG(); });
  const site = document.querySelector("[data-rb]");
  if (site) hero(site);
  window.MZ = { metalSVG, smallSVG, wordSVG, Ribbon, rb, hero, glint, finish, calm, toPath };
})();
