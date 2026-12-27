import type { FileT, Kind, Ledger, Msg, Ticket, User, Verify } from "../lib/types";
export type Ov = {
  users: number; new_users: number; pending: number; blocked: number; balances: number; days: { day: string; sent: number; ok: number; bad: number; income: number; cost_usd: number }[]; tickets: number; queue: number;
  top: { id: number; name: string; surname: string; phone: string; n: number }[]; telegram_ready: boolean; telegram_error: string; telegram_balance: number | null; sms_ready: boolean; sms_error: string; backup_error: string; sms_balance: string | null; pay: string[]; topups: number; asks: number;
};
export type URow = { id: number; phone: string; name: string; surname: string; role: "user" | "admin"; verify: Verify; kind: Kind; kind_ask: Kind | ""; blocked: boolean; balance: number; created_at: string; last_seen_at: string | null; sent: number };
export type UOne = {
  user: User & { verify_note: string; blocked: boolean; block_reason: string; daily_limit: number | null; last_seen_at: string | null; used_today: number; same_ip: number; terms_at: string | null };
  access: { kind: "panel" | "api"; ip: string; device: string; country: string; agent: string; tz: string; hits: number; first_at: string; last_at: string; odd_tz: boolean; blocked: boolean }[]; kin: { id: number; name: string; surname: string; phone: string; verify: Verify; blocked: boolean }[];
  files: FileT[]; project_max: number; stats: { sent: number; bad: number; spent: number }; ledger: Ledger[]; messages: Msg[]; projects: { id: number; name: string; about: string; link: string; webhook_url: string; keys: number }[]; default_limit: number; limits: { hour: number; day: number; month: number };
};
export type AMsg = Msg & { user_id: number; user: string; project: string; cost_usd: number };
export type ATicket = Omit<Ticket, "files"> & { files: FileT[];  user_id: number; name: string; surname: string; phone: string };
export type Conf = { price_telegram: number; basic_hourly: number; basic_daily: number; basic_monthly: number; hourly_limit: number; daily_limit: number; monthly_limit: number; projects_basic: number; projects_person: number; projects_yatt: number; projects_mchj: number; welcome_bonus: number; require_verify: boolean; signup_open: boolean; only_uz: boolean; no_vpn: boolean; support_contact: string; pay_card: string; pay_card_name: string };
export type APay = { id: number; provider: string; amount: number; status: string; txn: string | null; created_at: string; paid_at: string | null; user_id: number; user: string; phone: string };
export type Topup = { id: number; user_id: number; amount: number; payer: string; telegram: string; phone: string; status: "pending" | "approved" | "rejected"; reason: string; ip: string; created_at: string; decided_at: string | null; user: string; balance: number; blocked: boolean; admin: string | null; pdf: boolean };
export type Aud = { id: number; action: string; data: Record<string, unknown>; ip: string; created_at: string; user_id: number | null; admin: string | null; user: string | null };
export const vTag = (u: { verify: Verify; blocked: boolean; kind_ask?: string }): [string, string] => (u.blocked ? ["Bloklangan", "st-bad"] : u.kind_ask ? ["Kutmoqda", "st-wait"] : u.verify === "ok" ? ["Tasdiqlangan", "st-ok"] : u.verify === "pending" ? ["Kutmoqda", "st-wait"] : u.verify === "rejected" ? ["Rad etilgan", "st-bad"] : ["Yangi", ""]);
