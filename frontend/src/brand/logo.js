/* DV_LOGO: MIZAN logosi + "Devs". Belgi va MIZAN yozuvi window.MZ dan oʻzgarishsiz olinadi.
   "Devs" MIZAN harflarining oʻlchamida (bosh harf 68, keng, tekis kesilgan), lekin chizigʻi ingichka va ikkinchi darajali rangda. */
(() => {
  let n = 0;
  // Koordinatalar MIZAN yozuvi bilan bir oʻlchovda: bosh harf balandligi 68, tagi 68 da. "v" MIZAN dagi chiziqsiz A ning aksi.
  const D = "M4.5 4.5H31C52 4.5 65 15.5 65 34S52 63.5 31 63.5H4.5Z";
  const E = "M97.5 42.5H147.5C147.5 29 138 21.5 122.5 21.5S97 29.5 97 42.5 106.5 63.5 122.5 63.5C133.5 63.5 141.5 60 145.5 53.5";
  const V = "M171 17L198 62.5 225 17";
  const S = "M294 29C290.5 24 283.5 21.5 273.5 21.5 260 21.5 252.5 25.2 252.5 31.7 252.5 38.7 260 40.5 273.5 42.3 287.5 44.2 295.5 46.2 295.5 53.2 295.5 59.9 287.5 63.5 273.5 63.5 262 63.5 254 60.5 250.5 55";
  const devsSVG = (color = "currentColor", cls = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 300 68" aria-hidden="true"><path d="${D}${E}${V}${S}" fill="none" stroke="${color}" stroke-width="8.5" stroke-miterlimit="8"/></svg>`;
  const themeOf = (t) => t || document.documentElement.dataset.theme || "dark";

  /** Faqat belgi. size:"login" da haykaltarosh metall lenta, "nav" da mayda oʻlchamda ham toza koʻrinadigan yaxlit belgi. */
  function mark({ theme, size = "nav", cls = "" } = {}) {
    const dark = themeOf(theme) !== "light";
    if (size === "login") return MZ.metalSVG({ cls, edge: 5 });
    const id = `dvm${++n}`;
    const stops = dark ? [["0", "#CDB48F"], [".2", "#EADBC4"], [".42", "#A79C90"], [".62", "#E9E2D8"], [".8", "#B3A492"], ["1", "#F0DFC5"]]
                       : [["0", "#2A2723"], [".3", "#0F1114"], [".62", "#33302B"], ["1", "#0F1114"]];
    const g = `<defs><linearGradient id="${id}" x1="0" y1=".9" x2="1" y2=".2">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient></defs>`;
    return MZ.smallSVG(`url(#${id})`, cls).replace(/(<svg[^>]*>)/, `$1${g}`);
  }
  /** Toʻliq logo. Yozuv ranglari CSS dan (.dvl-w, .dvl-d), shuning uchun mavzu almashganda oʻzi moslashadi;
      belgi mavzuga bogʻliq: theme berilmasa html[data-theme] olinadi, almashganda qayta chaqiring. */
  function lockup({ size = "nav", theme } = {}) {
    return `<span class="dvl dvl-${size}" role="img" aria-label="MIZAN Devs"><span class="dvl-m">${mark({ theme, size })}</span><span class="dvl-t"><span class="dvl-w">${MZ.wordSVG()}</span><span class="dvl-d">${devsSVG()}</span></span></span>`;
  }
  window.DV_LOGO = { lockup, mark, devsSVG };
})();
