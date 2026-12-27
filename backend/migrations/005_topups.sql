-- Kartaga o'tkazib, chek bilan yuborilgan to'ldirish so'rovlari
CREATE TABLE topups (
  id bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount > 0),
  payer text NOT NULL, telegram text NOT NULL, phone text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '',
  receipt_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, decided_by bigint REFERENCES users
);
CREATE INDEX topups_list ON topups (status, id DESC);
CREATE INDEX topups_user ON topups (user_id, id DESC);
CREATE UNIQUE INDEX topups_one_pending ON topups (user_id) WHERE status = 'pending';
-- Bitta chek ikki marta o'tmaydi, boshqa hisobdan ham
CREATE UNIQUE INDEX topups_receipt_once ON topups (receipt_hash) WHERE status <> 'rejected';
CREATE TABLE receipts (topup_id bigint PRIMARY KEY REFERENCES topups ON DELETE CASCADE, image bytea NOT NULL);
