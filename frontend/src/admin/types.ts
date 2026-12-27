import type { Ledger, Msg, Ticket, User, Verify } from "../lib/types";
export type Ov = {
  users: number; new_users: number; pending: number; blocked: number; balances: number; days: { day: string; sent: number; ok: number; bad: number; income: number; cost_usd: number }[]; tickets: number; queue: number;
  top: { id: number; name: string; surname: string; phone: string; n: number }[]; telegram_ready: boolean; telegram_error: string; telegram_balance: number | null; sms_ready: boolean; sms_error: string; backup_error: string; sms_balance: string | null;
};
export type URow = { id: number; phone: string; name: string; surname: string; role: "user" | "admin"; verify: Verify; blocked: boolean; balance: number; created_at: string; last_seen_at: string | null; sent: number };
export type UOne = {
  user: User & { verify_note: string; blocked: boolean; block_reason: string; daily_limit: number | null; last_seen_at: string | null; used_today: number };
  stats: { sent: number; bad: number; spent: number }; ledger: Ledger[]; messages: Msg[]; projects: { id: number; name: string; webhook_url: string; keys: number }[]; default_limit: number;
};
export type AMsg = Msg & { user_id: number; user: string; project: string; cost_usd: number };
export type ATicket = Ticket & { user_id: number; name: string; surname: string; phone: string };
export type Conf = { price_telegram: number; daily_limit: number; welcome_bonus: number; require_verify: boolean; signup_open: boolean };
export type Aud = { id: number; action: string; data: Record<string, unknown>; ip: string; created_at: string; user_id: number | null; admin: string | null; user: string | null };
export const vTag = (u: { verify: Verify; blocked: boolean }): [string, string] => (u.blocked ? ["Bloklangan", "st-bad"] : u.verify === "ok" ? ["Tasdiqlangan", "st-ok"] : u.verify === "pending" ? ["Kutmoqda", "st-wait"] : u.verify === "rejected" ? ["Rad etilgan", "st-bad"] : ["Yangi", ""]);
