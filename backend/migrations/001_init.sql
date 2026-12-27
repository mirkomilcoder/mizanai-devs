CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone text NOT NULL UNIQUE,
  phone_verified boolean NOT NULL DEFAULT false,
  password_hash text NOT NULL,
  name text NOT NULL DEFAULT '',
  surname text NOT NULL DEFAULT '',
  age int,
  purpose text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  verify text NOT NULL DEFAULT 'none' CHECK (verify IN ('none','pending','ok','rejected')),
  verify_note text NOT NULL DEFAULT '',      -- foydalanuvchi yozgani
  verify_reason text NOT NULL DEFAULT '',    -- rad etish sababi
  verify_requested_at timestamptz,
  verified_at timestamptz,
  blocked boolean NOT NULL DEFAULT false,
  block_reason text NOT NULL DEFAULT '',
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  daily_limit int,                           -- bo'sh: umumiy sozlama
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);
CREATE INDEX users_created ON users (created_at DESC);
CREATE INDEX users_pending ON users (verify_requested_at) WHERE verify = 'pending';

CREATE TABLE sessions (
  id text PRIMARY KEY,                       -- token hash'i
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  ip text NOT NULL DEFAULT '', agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_exp ON sessions (expires_at);

CREATE TABLE phone_codes (
  id text PRIMARY KEY,
  phone text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup','reset')),
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE projects (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  webhook_url text NOT NULL DEFAULT '',
  webhook_secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_user ON projects (user_id);

CREATE TABLE api_keys (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  name text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('live','test')),
  hash text NOT NULL UNIQUE,
  mask text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX api_keys_project ON api_keys (project_id);

CREATE TABLE messages (
  id text PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  key_id bigint REFERENCES api_keys ON DELETE SET NULL,   -- bo'sh: paneldan
  channel text NOT NULL DEFAULT 'telegram',
  mode text NOT NULL CHECK (mode IN ('live','test')),
  phone text NOT NULL,
  code text,                                 -- yuborilgach o'chiriladi
  code_mask text NOT NULL,
  ttl int NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','delivered','read','failed')),
  error text NOT NULL DEFAULT '',
  price bigint NOT NULL DEFAULT 0,
  refunded boolean NOT NULL DEFAULT false,
  provider_id text,
  provider_cost numeric(10,4),
  idem_key text,
  attempts int NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz, delivered_at timestamptz, read_at timestamptz, failed_at timestamptz
);
CREATE UNIQUE INDEX messages_idem ON messages (project_id, mode, idem_key) WHERE idem_key IS NOT NULL;
CREATE INDEX messages_queue ON messages (next_at) WHERE status IN ('queued','sending','sent');
CREATE INDEX messages_list ON messages (project_id, mode, created_at DESC);
CREATE INDEX messages_all ON messages (created_at DESC);
CREATE INDEX messages_user ON messages (user_id, created_at DESC);
CREATE INDEX messages_phone ON messages (phone, created_at DESC);
CREATE UNIQUE INDEX messages_provider ON messages (provider_id) WHERE provider_id IS NOT NULL;

CREATE TABLE daily_usage (
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  n int NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

-- Pul daftari: balans faqat shu yozuvlar bilan birga, bitta tranzaksiyada o'zgaradi. O'chirilmaydi, tahrirlanmaydi.
CREATE TABLE ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('message','refund','admin','topup')),
  amount bigint NOT NULL CHECK (amount <> 0),
  balance_after bigint NOT NULL,
  message_id text,
  admin_id bigint REFERENCES users,
  note text NOT NULL DEFAULT '',
  idem_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_user ON ledger (user_id, id DESC);
CREATE UNIQUE INDEX ledger_refund_once ON ledger (message_id) WHERE kind = 'refund';
CREATE UNIQUE INDEX ledger_charge_once ON ledger (message_id) WHERE kind = 'message';
CREATE FUNCTION ledger_frozen() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ledger yozuvi o''zgartirilmaydi'; END $$;
CREATE TRIGGER ledger_no_change BEFORE UPDATE OR DELETE ON ledger FOR EACH ROW EXECUTE FUNCTION ledger_frozen();

CREATE TABLE request_logs (
  id text PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  mode text NOT NULL, key_mask text NOT NULL DEFAULT '',
  method text NOT NULL, path text NOT NULL, status int NOT NULL, ms real NOT NULL,
  error text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '',
  request jsonb, response jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_logs_list ON request_logs (project_id, mode, created_at DESC);
CREATE INDEX request_logs_old ON request_logs (created_at);

CREATE TABLE webhook_deliveries (
  id text PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  message_id text,
  event text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','failed')),
  attempts int NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  http_status int, error text NOT NULL DEFAULT '', ms real,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX webhook_queue ON webhook_deliveries (next_at) WHERE status = 'pending';
CREATE INDEX webhook_list ON webhook_deliveries (project_id, created_at DESC);

CREATE TABLE tickets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  topic text NOT NULL, body text NOT NULL, ref text NOT NULL DEFAULT '',
  reply text NOT NULL DEFAULT '', replied_at timestamptz, replied_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_open ON tickets (created_at) WHERE replied_at IS NULL;
CREATE INDEX tickets_user ON tickets (user_id, id DESC);

CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id bigint REFERENCES users, user_id bigint REFERENCES users,
  action text NOT NULL, data jsonb NOT NULL DEFAULT '{}', ip text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_time ON audit (id DESC);
CREATE FUNCTION audit_frozen() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'jurnal yozuvi o''zgartirilmaydi'; END $$;
CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION audit_frozen();
