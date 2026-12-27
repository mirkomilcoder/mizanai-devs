export type Mode = "live" | "test";
export type Verify = "none" | "pending" | "ok" | "rejected";
export type User = {
  id: number; phone: string; phone_verified: boolean; name: string; surname: string; age: number; purpose: string; role: "user" | "admin";
  verify: Verify; verify_reason: string; verify_requested_at: string | null; verified_at: string | null; kind: Kind; kind_ask: Kind | ""; org: string; stir: string; balance: number; created_at: string;
};
export type ProjectT = { id: number; name: string; about: string; link: string; created_at: string; keys: number; sent: boolean };
export type Me = { user: User; projects: ProjectT[]; limit: { used: number; max: number; hour: number; used_hour: number; month: number; used_month: number }; price: number; require_verify: boolean; full_limit: number; own_limit: boolean; project_max: number; levels: { hour: number; day: number; month: number; projects: number }[]; telegram_ready: boolean; pay: Prov[]; card: { number: string; name: string } | null; topup: { id: number; amount: number; status: "pending" | "approved" | "rejected"; reason: string; created_at: string; decided_at: string | null } | null };
export type MStatus = "queued" | "sent" | "delivered" | "read" | "failed";
export type Msg = {
  id: string; channel: "telegram"; to: string; status: MStatus; price: number; mode: Mode; created_at: string; sent_at: string | null; delivered_at: string | null;
  read_at: string | null; failed_at: string | null; error?: string; error_message?: string; code: string; source: "api" | "panel"; ttl: number;
};
export type Paged<T> = { items: T[]; more: boolean };
export type Day = { day: string; sent: number; ok: number; bad: number; read: number; cost: number };
export type Stats = { days: Day[]; errors: { error: string; text: string; n: number }[]; speed: number | null };
export type HomeT = { stats: Stats; last: Msg[]; failed_today: number; webhook_failed: number };
export type Key = { id: number; name: string; mode: Mode; mask: string; created_at: string; last_used_at: string | null };
export type Delivery = { id: string; message_id: string | null; event: string; payload: Record<string, unknown>; status: "pending" | "ok" | "failed"; attempts: number; http_status: number | null; error: string; ms: number | null; created_at: string };
export type Log = { id: string; key_mask: string; method: string; path: string; status: number; ms: number; error: string; ip: string; request: Record<string, unknown> | null; response: Record<string, unknown> | null; created_at: string };
export type Ledger = { id: number; kind: "topup" | "admin" | "refund" | "message"; amount: number; balance_after: number; message_id?: string | null; note: string; created_at: string; admin?: string | null };
export type Ticket = { id: number; topic: string; body: string; ref: string; reply: string; replied_at: string | null; created_at: string; files: string[] };
export type Kind = "person" | "yatt" | "mchj";
export type FileT = { id: string; name: string; kind: "image" | "pdf" | "text"; size: number };
export type Prov = "click" | "payme";
export type Pay = { id: number; provider: Prov; amount: number; status: "pending" | "processing" | "paid" | "cancelled" | "expired" };
export type Device = { id: string; ip: string; agent: string; created_at: string; current: boolean };
