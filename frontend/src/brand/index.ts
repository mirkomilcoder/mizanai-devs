import "./ribbon-v1.js";
import "./logo.js";
import "./curves.js";
import "./icons.js";
import "./motion.js";

type El = Element | null;
type Win = {
  MZ: { wordSVG(): string; metalSVG(o: object): string };
  DV_LOGO: { lockup(o: { size: string; theme?: string }): string; devsSVG(): string };
  DV_CURVE: {
    horizon(e: El, o: { value: number; max: number; label: string; stop?: boolean }): void;
    meter(o: { value: number; max: number; label: string; stop?: boolean }): string;
    ribbon(e: El, o: { days: { l: string; t: string; sent: number; ok: number }[]; height: number; unit: string }): void;
    line(e: El, o: { points: { l: string; t?: string; v: number }[]; unit: string; height: number }): void;
    loader(): string;
  };
  DV_MOTION: {
    intro(e: El, o?: object): { destroy(): void };
    count(e: El, a: number, b: number, o?: { unit?: string }): void;
    copied(e: El): void; swap(e: El): void; calm(): boolean;
    sendFlight(o: { from: El; to?: El; text: string; onLand(): void }): void;
  };
  DV_ICONS: { names: string[] };
};
const w = window as unknown as Win;
export const MZ = w.MZ, LOGO = w.DV_LOGO, CURVE = w.DV_CURVE, MOTION = w.DV_MOTION, ICONS = w.DV_ICONS;
