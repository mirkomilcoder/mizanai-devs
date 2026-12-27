-- Balansni Click va Payme orqali to'ldirish. Pul ledger'ga faqat to'lov tizimi tasdiqlaganda, shu tranzaksiyada tushadi.
CREATE TABLE payments (
  id bigint GENERATED ALWAYS AS IDENTITY (START WITH 100001) PRIMARY KEY,   -- to'lov tizimiga beriladigan hisob raqami
  user_id bigint NOT NULL REFERENCES users ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('payme','click')),
  amount bigint NOT NULL CHECK (amount > 0),                                -- so'm
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','paid','cancelled','expired')),
  txn text,                                  -- to'lov tizimidagi tranzaksiya
  state int NOT NULL DEFAULT 0,              -- Payme holati: 1, 2, -1, -2
  create_ms bigint NOT NULL DEFAULT 0, perform_ms bigint NOT NULL DEFAULT 0, cancel_ms bigint NOT NULL DEFAULT 0,
  reason int,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE UNIQUE INDEX payments_txn ON payments (provider, txn) WHERE txn IS NOT NULL;
CREATE INDEX payments_user ON payments (user_id, id DESC);
CREATE INDEX payments_open ON payments (created_at) WHERE status IN ('pending','processing');
CREATE INDEX payments_ms ON payments (create_ms) WHERE provider = 'payme' AND txn IS NOT NULL;
