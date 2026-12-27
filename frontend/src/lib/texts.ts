export const PURPOSE = ["Oʻz biznesim uchun", "Mijozlarim loyihalari uchun", "Kompaniyada dasturchiman", "Oʻrganish va sinash uchun", "Boshqa"];
export const KIND = { person: "Jismoniy shaxs", yatt: "YATT", mchj: "MChJ" } as const;
export const LEDGER: Record<string, string> = { topup: "Toʻldirish", admin: "Toʻldirish", refund: "Qaytarildi", message: "Telegram kodi" };
export const ledgerName = (x: { kind: string; amount: number; note: string }) => (x.kind === "topup" ? (x.amount < 0 ? `Qaytarildi, ${x.note}` : `Toʻldirish, ${x.note}`) : x.kind === "admin" ? (x.amount < 0 ? "Yechildi" : x.note === "Tanishuv sovgʻasi" ? x.note : "Toʻldirish") : LEDGER[x.kind] ?? x.kind);
/** Nega yetmadi: foydalanuvchi nima qilsin */
export const TIP: Record<string, string> = {
  not_delivered: "Odam internetda boʻlmagan. Kodni qayta soʻrashni taklif qiling.",
  no_telegram: "Raqamni tekshiring yoki kodni boshqa yoʻl bilan yuboring.",
  provider: "Birozdan keyin qayta yuboring.",
  test: "+998 90 000 00 01 raqami xatoni sinash uchun.",
};
