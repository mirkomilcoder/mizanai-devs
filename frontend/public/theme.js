// Birinchi chizishdan oldin: yorug' ko'rinish tanlangan bo'lsa, ekran miltillamaydi
try { if (localStorage.getItem("dv.theme") === "light") { document.documentElement.dataset.theme = "light"; document.querySelector('meta[name="theme-color"]').content = "#F2EFE8"; } } catch (e) { /* xususiy rejim */ }
